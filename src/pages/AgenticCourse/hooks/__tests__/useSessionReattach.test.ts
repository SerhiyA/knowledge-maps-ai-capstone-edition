import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';

vi.mock('@/services/agenticPipeline', () => ({
  agenticPipelineService: {
    findActiveSessionForCourse: vi.fn(),
  },
}));

import { useSessionReattach } from '../useSessionReattach';
import { agenticPipelineService } from '@/services/agenticPipeline';

const findActiveSessionForCourse = agenticPipelineService.findActiveSessionForCourse as ReturnType<typeof vi.fn>;
const attachToSession = vi.fn();

/** Flush all pending microtasks (multiple ticks handles chained promises). */
async function flushMicrotasks(ticks = 5): Promise<void> {
  for (let i = 0; i < ticks; i++) {
    await Promise.resolve();
  }
}

describe('useSessionReattach', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    findActiveSessionForCourse.mockResolvedValue(null);
    attachToSession.mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('looks up active session and attaches when courseId is set and no active session', async () => {
    findActiveSessionForCourse.mockResolvedValueOnce({ sessionId: 's1', status: 'running', resultMapJson: null, resultValidationJson: null, vectorStoreId: null });
    renderHook(() => useSessionReattach({ courseId: 'c1', attachToSession, hasActiveSession: false }));
    // Flush the first attempt's promise chain.
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledWith('c1');
    expect(attachToSession).toHaveBeenCalledWith('s1');
  });

  it('does nothing when no active session is found', async () => {
    renderHook(() => useSessionReattach({ courseId: 'c1', attachToSession, hasActiveSession: false }));
    // Flush attempt 0.
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);
    // Attempt 1 at +800ms.
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(2);
    // Attempt 2 at +1500ms.
    await vi.advanceTimersByTimeAsync(1500);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(3);
    expect(attachToSession).not.toHaveBeenCalled();
  });

  it('skips lookup when courseId is undefined', async () => {
    renderHook(() => useSessionReattach({ courseId: undefined, attachToSession, hasActiveSession: false }));
    await vi.advanceTimersByTimeAsync(10);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).not.toHaveBeenCalled();
    expect(attachToSession).not.toHaveBeenCalled();
  });

  it('skips lookup when hasActiveSession is true', async () => {
    renderHook(() => useSessionReattach({ courseId: 'c1', attachToSession, hasActiveSession: true }));
    await vi.advanceTimersByTimeAsync(10);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).not.toHaveBeenCalled();
    expect(attachToSession).not.toHaveBeenCalled();
  });

  it('does not re-fire on re-render for the same courseId', async () => {
    findActiveSessionForCourse.mockResolvedValueOnce({ sessionId: 's1', status: 'running', resultMapJson: null, resultValidationJson: null, vectorStoreId: null });
    const { rerender } = renderHook(
      ({ courseId, hasActiveSession }: { courseId: string | undefined; hasActiveSession: boolean }) =>
        useSessionReattach({ courseId, attachToSession, hasActiveSession }),
      { initialProps: { courseId: 'c1', hasActiveSession: false } },
    );
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);
    // Re-render with the same courseId — should NOT re-fire.
    rerender({ courseId: 'c1', hasActiveSession: false });
    rerender({ courseId: 'c1', hasActiveSession: false });
    await vi.advanceTimersByTimeAsync(10);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);
  });

  it('re-fires when courseId changes', async () => {
    findActiveSessionForCourse.mockResolvedValue(null);
    const { rerender } = renderHook(
      ({ courseId, hasActiveSession }: { courseId: string | undefined; hasActiveSession: boolean }) =>
        useSessionReattach({ courseId, attachToSession, hasActiveSession }),
      { initialProps: { courseId: 'c1', hasActiveSession: false } },
    );
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);
    rerender({ courseId: 'c2', hasActiveSession: false });
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(2);
    expect(findActiveSessionForCourse).toHaveBeenLastCalledWith('c2');
  });

  it('does not call attachToSession if the courseId changed before the lookup resolved (cancellation)', async () => {
    let resolveLookup: (val: any) => void = () => {};
    findActiveSessionForCourse.mockImplementationOnce(
      () => new Promise((r) => { resolveLookup = r; }),
    );
    const { rerender, unmount } = renderHook(
      ({ courseId, hasActiveSession }: { courseId: string | undefined; hasActiveSession: boolean }) =>
        useSessionReattach({ courseId, attachToSession, hasActiveSession }),
      { initialProps: { courseId: 'c1', hasActiveSession: false } },
    );
    // While the lookup is still pending, switch courseId / unmount.
    rerender({ courseId: 'c2', hasActiveSession: false });
    // Now resolve the c1 lookup with a session — but cancellation flag should prevent attach.
    resolveLookup({ sessionId: 's-stale', status: 'running', resultMapJson: null, resultValidationJson: null, vectorStoreId: null });
    await vi.advanceTimersByTimeAsync(10);
    await flushMicrotasks();
    // attachToSession should NOT have been called with 's-stale'.
    expect(attachToSession).not.toHaveBeenCalledWith('s-stale');
    unmount();
  });

  it('retries up to 3 times when the first lookup returns null', async () => {
    // First two return null, third returns a session.
    findActiveSessionForCourse.mockResolvedValueOnce(null);
    findActiveSessionForCourse.mockResolvedValueOnce(null);
    findActiveSessionForCourse.mockResolvedValueOnce({ sessionId: 's1', status: 'running', resultMapJson: null, resultValidationJson: null, vectorStoreId: null });

    renderHook(() => useSessionReattach({ courseId: 'c1', attachToSession, hasActiveSession: false }));

    // Flush attempt 0 (immediate).
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);

    // Second attempt at 800ms.
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(2);

    // Third attempt at 800 + 1500 = 2300ms total.
    await vi.advanceTimersByTimeAsync(1500);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(3);
    expect(attachToSession).toHaveBeenCalledWith('s1');
  });

  it('gives up after 3 failed attempts', async () => {
    findActiveSessionForCourse.mockResolvedValue(null); // always null
    renderHook(() => useSessionReattach({ courseId: 'c1', attachToSession, hasActiveSession: false }));

    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(800);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1500);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(3);
    expect(attachToSession).not.toHaveBeenCalled();

    // Wait extra time — no further calls.
    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(3);
  });

  it('cancellation flag stops scheduled retries', async () => {
    findActiveSessionForCourse.mockResolvedValue(null);
    const { unmount } = renderHook(() => useSessionReattach({ courseId: 'c1', attachToSession, hasActiveSession: false }));
    await flushMicrotasks();
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);

    // Unmount before retries fire.
    unmount();
    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();
    // Still only 1 call — retries cancelled.
    expect(findActiveSessionForCourse).toHaveBeenCalledTimes(1);
  });
});
