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
    expect(result.current.status).toBe('running');
    expect(result.current.messages.some((m) => m.content === 'rename root to X' && m.role === 'user')).toBe(true);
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
});
