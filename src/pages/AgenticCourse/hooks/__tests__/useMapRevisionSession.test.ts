import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

vi.mock('@/services/agenticPipeline', () => ({
  agenticPipelineService: {
    createSession: vi.fn(async () => 'rev-session-1'),
  },
}));

import { useMapRevisionSession } from '../useMapRevisionSession';
import { agenticPipelineService } from '@/services/agenticPipeline';

const createSession = agenticPipelineService.createSession as ReturnType<typeof vi.fn>;
const attachToSession = vi.fn();

describe('useMapRevisionSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createSession.mockResolvedValue('rev-session-1');
  });

  it('creates and caches a session per mapId on first call', async () => {
    const { result } = renderHook(() => useMapRevisionSession({ courseId: 'c1', attachToSession }));
    let id1 = '';
    let id2 = '';
    await act(async () => { id1 = await result.current.getOrCreateSessionFor('map-1'); });
    await act(async () => { id2 = await result.current.getOrCreateSessionFor('map-1'); });
    expect(id1).toBe('rev-session-1');
    expect(id2).toBe('rev-session-1');
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(attachToSession).toHaveBeenCalledWith('rev-session-1');
  });

  it('creates a separate session for a different mapId', async () => {
    createSession.mockResolvedValueOnce('rev-A').mockResolvedValueOnce('rev-B');
    const { result } = renderHook(() => useMapRevisionSession({ courseId: 'c1', attachToSession }));
    let a = '';
    let b = '';
    await act(async () => { a = await result.current.getOrCreateSessionFor('map-A'); });
    await act(async () => { b = await result.current.getOrCreateSessionFor('map-B'); });
    expect(a).toBe('rev-A');
    expect(b).toBe('rev-B');
    expect(createSession).toHaveBeenCalledTimes(2);
  });

  it('reset() clears the cache so the next call creates a fresh session', async () => {
    const { result } = renderHook(() => useMapRevisionSession({ courseId: 'c1', attachToSession }));
    await act(async () => { await result.current.getOrCreateSessionFor('map-1'); });
    act(() => result.current.reset());
    await act(async () => { await result.current.getOrCreateSessionFor('map-1'); });
    expect(createSession).toHaveBeenCalledTimes(2);
  });
});
