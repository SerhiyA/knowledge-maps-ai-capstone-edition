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
  },
}));

import { useAgenticPipeline } from '.././useAgenticPipeline';
import { agenticPipelineService } from '@/services/agenticPipeline';

describe('useAgenticPipeline.reviseMap', () => {
  beforeEach(() => vi.clearAllMocks());

  it('appends the user message, sets status running, calls service.reviseMap', async () => {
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
    // The user message is no longer optimistically appended — it arrives via the AgenticMessage
    // subscription (mocked here as a no-op). What we DO assert is that the service was called and
    // status is 'running'.
    expect(result.current.status).toBe('running');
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
