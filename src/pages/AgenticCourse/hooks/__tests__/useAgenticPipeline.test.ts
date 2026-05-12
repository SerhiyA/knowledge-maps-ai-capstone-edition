import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('@/services/agenticPipeline', () => ({
  agenticPipelineService: {
    createSession: vi.fn(async () => 'session-1'),
    observeSessionStatus: vi.fn(() => ({ unsubscribe: vi.fn() })),
    observeMessages: vi.fn(() => ({ unsubscribe: vi.fn() })),
    startMapGeneration: vi.fn(),
    continueMapGeneration: vi.fn(),
    reviseMap: vi.fn(async () => ({ data: 'ok' })),
    getSession: vi.fn(async () => ({ sessionId: 'session-1', status: 'idle', resultMapJson: null, resultValidationJson: null, vectorStoreId: null })),
    listSessionMessages: vi.fn(async () => []),
    markSessionConsumed: vi.fn(async () => {}),
  },
}));

import { useAgenticPipeline } from '.././useAgenticPipeline';
import { agenticPipelineService } from '@/services/agenticPipeline';

describe('useAgenticPipeline.reviseMap', () => {
  beforeEach(() => vi.clearAllMocks());

  it('optimistically appends the user message, sets status running, calls service.reviseMap', async () => {
    const { result } = renderHook(() => useAgenticPipeline());

    // Seed sessionId so reviseMap has somewhere to send to.
    await act(async () => {
      result.current.attachToSession('session-1');
    });

    await act(async () => {
      await result.current.reviseMap({
        courseId: 'c1',
        instruction: 'rename root to X',
      });
    });

    expect(agenticPipelineService.reviseMap).toHaveBeenCalledWith({
      sessionId: 'session-1',
      courseId: 'c1',
      instruction: 'rename root to X',
      parentConceptKey: undefined,
      compositeMapId: undefined,
    });
    expect(result.current.status).toBe('running');
    // The user message is optimistically appended so the chat shows it without waiting on the
    // AgenticMessage subscription. Dedup with the server-persisted copy happens in observeMessages.
    expect(result.current.messages.some((m) => m.role === 'user' && m.content === 'rename root to X')).toBe(true);
  });

  it('sets error status if the service throws', async () => {
    (agenticPipelineService.reviseMap as any).mockRejectedValueOnce(new Error('boom'));
    const { result } = renderHook(() => useAgenticPipeline());
    await act(async () => result.current.attachToSession('session-1'));
    await act(async () => {
      await result.current.reviseMap({ courseId: 'c1', instruction: 'x' });
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toMatch(/boom/);
  });

  it('forwards mapId to the service for saved-map revisions', async () => {
    const { result } = renderHook(() => useAgenticPipeline());
    await act(async () => result.current.attachToSession('session-1'));
    await act(async () => {
      await result.current.reviseMap({
        courseId: 'c1',
        instruction: 'rename root',
        mapId: 'map-99',
      });
    });
    expect(agenticPipelineService.reviseMap).toHaveBeenCalledWith(
      expect.objectContaining({ mapId: 'map-99' }),
    );
  });

  it('uses sessionIdOverride when provided (Story B path — fresh session not yet in stateRef)', async () => {
    const { result } = renderHook(() => useAgenticPipeline());
    // NOTE: do NOT call attachToSession. Simulate Story B where the session was just
    // created on the fly and the override is the only way to know its id.
    await act(async () => {
      await result.current.reviseMap({
        sessionIdOverride: 'fresh-session-99',
        courseId: 'c1',
        instruction: 'rename root',
        mapId: 'map-99',
      });
    });
    expect(agenticPipelineService.reviseMap).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'fresh-session-99',
      mapId: 'map-99',
    }));
    expect(result.current.status).toBe('running');
  });
});

describe('useAgenticPipeline optimistic user message on start', () => {
  beforeEach(() => vi.clearAllMocks());

  it('appends the topic as a user message immediately when starting a new course', async () => {
    const { result } = renderHook(() => useAgenticPipeline());

    await act(async () => {
      result.current.startFreeFormChat({ courseId: 'c1', topic: 'Tell me about transformers' });
    });

    expect(result.current.status).toBe('running');
    expect(result.current.messages.some(
      (m) => m.role === 'user' && m.content === 'Tell me about transformers',
    )).toBe(true);
  });

  it('dedups the optimistic local user message when the persisted server copy arrives', async () => {
    // Capture the message subscription handler so we can simulate the server delivering the user
    // message after the optimistic local append.
    let deliver: ((msg: any) => void) | null = null;
    (agenticPipelineService.observeMessages as any).mockImplementation((_id: string, cb: any) => {
      deliver = cb;
      return { unsubscribe: vi.fn() };
    });

    const { result } = renderHook(() => useAgenticPipeline());
    await act(async () => {
      result.current.startFreeFormChat({ courseId: 'c1', topic: 'transformers' });
    });
    // Optimistic local message present.
    const local = result.current.messages.find((m) => m.role === 'user');
    expect(local).toBeTruthy();
    expect(local!.id.startsWith('local-')).toBe(true);

    // Simulate the AgenticMessage subscription delivering the persisted server copy.
    await act(async () => {
      deliver!({ id: 'server-id-1', sessionId: 'session-1', role: 'user', content: 'transformers' });
    });

    const userMessages = result.current.messages.filter((m) => m.role === 'user');
    expect(userMessages).toHaveLength(1);
    expect(userMessages[0].id).toBe('server-id-1');
  });
});

describe('useAgenticPipeline.consumeForSave', () => {
  beforeEach(() => vi.clearAllMocks());

  it('clears sessionId, status and the transient result map but preserves the message history (so the user can still scroll the generation log after a successful save)', async () => {
    // Capture the messages subscription so we can simulate the server delivering some messages.
    let deliver: ((msg: any) => void) | null = null;
    (agenticPipelineService.observeMessages as any).mockImplementation((_id: string, cb: any) => {
      deliver = cb;
      return { unsubscribe: vi.fn() };
    });
    (agenticPipelineService.getSession as any).mockResolvedValueOnce({
      sessionId: 's1',
      status: 'completed',
      resultMapJson: '{"nodes":[],"edges":[]}',
      resultValidationJson: null,
      vectorStoreId: null,
    });

    const { result } = renderHook(() => useAgenticPipeline());

    await act(async () => {
      await result.current.attachToSession('s1');
    });
    await act(async () => {
      deliver!({ id: 'm1', sessionId: 's1', role: 'assistant', content: 'Architect: map ready', agentName: 'Architect' });
    });

    expect(result.current.sessionId).toBe('s1');
    expect(result.current.resultMapJson).toBe('{"nodes":[],"edges":[]}');
    expect(result.current.messages.length).toBeGreaterThan(0);

    await act(async () => {
      result.current.consumeForSave();
    });

    expect(result.current.sessionId).toBeNull();
    expect(result.current.resultMapJson).toBeNull();
    expect(result.current.resultValidationJson).toBeNull();
    expect(result.current.status).toBe('idle');
    // Messages must survive — that's the whole point vs. reset().
    expect(result.current.messages.length).toBeGreaterThan(0);
    // Server is told the session is done.
    expect(agenticPipelineService.markSessionConsumed).toHaveBeenCalledWith('s1');
  });

  it('does nothing harmful when called without an active session (idempotent on no-op state)', async () => {
    const { result } = renderHook(() => useAgenticPipeline());
    await act(async () => {
      result.current.consumeForSave();
    });
    expect(result.current.sessionId).toBeNull();
    expect(agenticPipelineService.markSessionConsumed).not.toHaveBeenCalled();
  });
});

describe('useAgenticPipeline.attachToSession hydration', () => {
  beforeEach(() => vi.clearAllMocks());

  it('attachToSession hydrates messages and session state before subscribing', async () => {
    (agenticPipelineService.listSessionMessages as any).mockResolvedValueOnce([
      { id: 'm1', sessionId: 's1', role: 'user', content: 'hi', createdAt: '2026-05-09T10:00:00Z' },
      { id: 'm2', sessionId: 's1', role: 'assistant', content: 'hello', createdAt: '2026-05-09T10:01:00Z' },
    ]);
    (agenticPipelineService.getSession as any).mockResolvedValueOnce({
      sessionId: 's1', status: 'running', resultMapJson: '{}', resultValidationJson: null, vectorStoreId: null,
    });

    const { result } = renderHook(() => useAgenticPipeline());
    await act(async () => {
      await result.current.attachToSession('s1');
    });

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[0].content).toBe('hi');
    expect(result.current.status).toBe('running');
    expect(result.current.resultMapJson).toBe('{}');
  });
});
