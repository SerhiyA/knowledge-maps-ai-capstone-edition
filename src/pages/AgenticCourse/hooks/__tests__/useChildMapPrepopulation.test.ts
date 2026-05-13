import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useChildMapPrepopulation } from '../useChildMapPrepopulation';
import type { LoadCourseState } from '../useLoadCourse';

const addLocalMessage = vi.fn();
const startChildMap = vi.fn();

function fakePipeline(overrides: Partial<{ sessionId: string | null }> = {}) {
  return {
    sessionId: overrides.sessionId ?? null,
    addLocalMessage,
    startChildMap,
  } as any;
}

function loaded(state: LoadCourseState) {
  return { state, refresh: vi.fn() } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useChildMapPrepopulation — route-state path (in-app child map navigation)', () => {
  it('prepopulates messages exactly once when a parent route-state is present and no session yet', () => {
    const pipeline = fakePipeline();
    renderHook(() => useChildMapPrepopulation({
      courseId: undefined,
      conceptKey: 'algorithms',
      routeState: { parentNode: { label: 'Algorithms', description: 'Sorting and search' }, parentTopic: 'CS101' },
      pipeline,
      loadedCourse: loaded({ status: 'idle' }),
      reattachResolved: true,
    }));
    expect(addLocalMessage).toHaveBeenCalledTimes(2);
    expect(startChildMap).not.toHaveBeenCalled();
  });

  it('does NOT prepopulate when pipeline already has a session', () => {
    const pipeline = fakePipeline({ sessionId: 's-existing' });
    renderHook(() => useChildMapPrepopulation({
      courseId: undefined,
      conceptKey: 'algorithms',
      routeState: { parentNode: { label: 'Algorithms', description: 'Sorting and search' }, parentTopic: 'CS101' },
      pipeline,
      loadedCourse: loaded({ status: 'idle' }),
      reattachResolved: true,
    }));
    expect(addLocalMessage).not.toHaveBeenCalled();
  });
});

describe('useChildMapPrepopulation — course-mode auto-start (reload of a child-map URL)', () => {
  const childMissingState: LoadCourseState = {
    status: 'child-map-missing',
    header: { courseId: 'c1', courseName: 'Algorithms 101', vectorStoreId: null },
    compositeMapId: 'cm1',
    rootMapConceptKey: 'algorithms',
    parentNodeLabels: ['A', 'B'],
  };

  it('starts a child-map generation when reattach has resolved with no session and the child map is missing', () => {
    const pipeline = fakePipeline({ sessionId: null });
    renderHook(() => useChildMapPrepopulation({
      courseId: 'c1',
      conceptKey: 'sorting-algorithms',
      routeState: null,
      pipeline,
      loadedCourse: loaded(childMissingState),
      reattachResolved: true,
    }));
    expect(startChildMap).toHaveBeenCalledTimes(1);
    expect(startChildMap).toHaveBeenCalledWith(expect.objectContaining({
      courseId: 'c1',
      parentConceptKey: 'sorting-algorithms',
      compositeMapId: 'cm1',
    }));
  });

  it('does NOT start generation while reattach is still pending — even if the child map is missing', () => {
    const pipeline = fakePipeline({ sessionId: null });
    renderHook(() => useChildMapPrepopulation({
      courseId: 'c1',
      conceptKey: 'sorting-algorithms',
      routeState: null,
      pipeline,
      loadedCourse: loaded(childMissingState),
      reattachResolved: false,
    }));
    expect(startChildMap).not.toHaveBeenCalled();
  });

  it('does NOT start generation if reattach already produced a session', () => {
    const pipeline = fakePipeline({ sessionId: 's-reattached' });
    renderHook(() => useChildMapPrepopulation({
      courseId: 'c1',
      conceptKey: 'sorting-algorithms',
      routeState: null,
      pipeline,
      loadedCourse: loaded(childMissingState),
      reattachResolved: true,
    }));
    expect(startChildMap).not.toHaveBeenCalled();
  });

  it('starts generation on the render where reattachResolved flips from false to true (waited for reattach)', () => {
    const pipeline = fakePipeline({ sessionId: null });
    const { rerender } = renderHook(
      ({ reattachResolved }: { reattachResolved: boolean }) =>
        useChildMapPrepopulation({
          courseId: 'c1',
          conceptKey: 'sorting-algorithms',
          routeState: null,
          pipeline,
          loadedCourse: loaded(childMissingState),
          reattachResolved,
        }),
      { initialProps: { reattachResolved: false } },
    );
    expect(startChildMap).not.toHaveBeenCalled();

    rerender({ reattachResolved: true });
    expect(startChildMap).toHaveBeenCalledTimes(1);
  });

  it('only fires once even across re-renders', () => {
    const pipeline = fakePipeline({ sessionId: null });
    const { rerender } = renderHook(() =>
      useChildMapPrepopulation({
        courseId: 'c1',
        conceptKey: 'sorting-algorithms',
        routeState: null,
        pipeline,
        loadedCourse: loaded(childMissingState),
        reattachResolved: true,
      }),
    );
    expect(startChildMap).toHaveBeenCalledTimes(1);
    rerender();
    rerender();
    expect(startChildMap).toHaveBeenCalledTimes(1);
  });

  it('does not auto-start when loadedCourse is in any state other than child-map-missing', () => {
    const pipeline = fakePipeline({ sessionId: null });
    renderHook(() => useChildMapPrepopulation({
      courseId: 'c1',
      conceptKey: 'sorting-algorithms',
      routeState: null,
      pipeline,
      loadedCourse: loaded({ status: 'loading' }),
      reattachResolved: true,
    }));
    expect(startChildMap).not.toHaveBeenCalled();
  });
});
