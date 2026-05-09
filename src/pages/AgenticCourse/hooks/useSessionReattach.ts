import { useEffect, useRef } from 'react';
import { agenticPipelineService } from '@/services/agenticPipeline';

interface UseSessionReattachArgs {
  courseId: string | undefined;
  attachToSession: (sessionId: string) => Promise<void> | void;
  hasActiveSession: boolean;
}

const RETRY_DELAYS_MS = [0, 800, 1500];   // 3 attempts: now, +800ms, +1500ms

// TEMP debug logging — remove once reattach is verified working in the browser.
const DBG = (msg: string, data?: unknown) =>
  // eslint-disable-next-line no-console
  console.log(`[reattach] ${msg}`, data ?? '');

export function useSessionReattach({ courseId, attachToSession, hasActiveSession }: UseSessionReattachArgs): void {
  // Tracks course IDs we've FINISHED attempting (succeeded OR exhausted retries).
  // We do NOT add to this on cancellation — a cancelled run (e.g., React 18 StrictMode
  // double-invoke) hasn't finished trying, so a re-mount must be allowed to retry.
  const finished = useRef<Set<string>>(new Set());

  useEffect(() => {
    DBG('effect fired', { courseId, hasActiveSession, alreadyFinished: courseId ? finished.current.has(courseId) : false });
    if (!courseId) { DBG('skip: no courseId'); return; }
    if (hasActiveSession) { DBG('skip: hasActiveSession=true'); return; }
    if (finished.current.has(courseId)) { DBG('skip: courseId already finished'); return; }

    let cancelled = false;
    const timeouts: ReturnType<typeof setTimeout>[] = [];

    const markFinished = () => finished.current.add(courseId);

    const tryLookup = async (attemptIndex: number): Promise<void> => {
      if (cancelled) { DBG('cancelled before lookup', { attemptIndex }); return; }
      DBG('lookup start', { attemptIndex, courseId });
      try {
        const result = await agenticPipelineService.findActiveSessionForCourse(courseId);
        if (cancelled) { DBG('cancelled after lookup', { attemptIndex }); return; }
        DBG('lookup result', { attemptIndex, result });
        if (result) {
          DBG('attaching session', { sessionId: result.sessionId });
          await attachToSession(result.sessionId);
          if (cancelled) { DBG('cancelled after attach', { attemptIndex }); return; }
          markFinished();
          DBG('attach complete');
          return;
        }
        const nextIndex = attemptIndex + 1;
        if (nextIndex < RETRY_DELAYS_MS.length) {
          DBG('scheduling retry', { nextIndex, delayMs: RETRY_DELAYS_MS[nextIndex] });
          const t = setTimeout(() => { void tryLookup(nextIndex); }, RETRY_DELAYS_MS[nextIndex]);
          timeouts.push(t);
        } else {
          DBG('giving up — no session after all retries');
          markFinished();
        }
      } catch (err) {
        DBG('lookup ERROR', err);
        const nextIndex = attemptIndex + 1;
        if (nextIndex < RETRY_DELAYS_MS.length) {
          DBG('scheduling retry after error', { nextIndex });
          const t = setTimeout(() => { void tryLookup(nextIndex); }, RETRY_DELAYS_MS[nextIndex]);
          timeouts.push(t);
        } else {
          markFinished();
        }
      }
    };

    void tryLookup(0);

    return () => {
      cancelled = true;
      for (const t of timeouts) clearTimeout(t);
      // Intentionally do NOT mark finished here — cancellation means the work didn't
      // get to complete, and we want the next mount (StrictMode re-mount, route change,
      // etc.) to be free to retry.
    };
  }, [courseId, hasActiveSession, attachToSession]);
}
