import { useCallback, useEffect, useState } from 'react';
import { courseService } from '@/services/course';
import type { LoadedMapNode, LoadedMapEdge } from '@/services/course';

export interface CourseHeader {
  courseId: string;
  courseName: string;
  vectorStoreId: string | null;
}

export interface LoadedCourse extends CourseHeader {
  compositeMapId: string;
  mapId: string;
  rootMapConceptKey: string;
  nodes: LoadedMapNode[];
  edges: LoadedMapEdge[];
}

export type LoadCourseState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'no-composite-map'; header: CourseHeader }
  | {
      status: 'child-map-missing';
      header: CourseHeader;
      compositeMapId: string;
      rootMapConceptKey: string;
      parentNodeLabels: string[];
    }
  | { status: 'loaded'; course: LoadedCourse };

interface UseLoadCourseResult {
  state: LoadCourseState;
  refresh: () => void;
}

export function useLoadCourse(courseId: string | undefined, conceptKey?: string): UseLoadCourseResult {
  const [state, setState] = useState<LoadCourseState>({ status: 'idle' });
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    if (!courseId) {
      setState({ status: 'idle' });
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    setState({ status: 'loading' });

    (async () => {
      try {
        const courseData = await courseService.getCourse(courseId);
        if (!courseData || cancelled) return;
        const courseName = (courseData as any).name as string;
        const vectorStoreId = (courseData as any).vectorStoreId ?? null;
        const header: CourseHeader = { courseId, courseName, vectorStoreId };

        const compositeMaps = await courseService.listCompositeMapsForCourse(courseId);
        if (compositeMaps.length === 0) {
          if (cancelled) return;
          setState({ status: 'no-composite-map', header });
          return;
        }
        const compositeMap = compositeMaps[0] as any;
        const targetConceptKey = conceptKey || compositeMap.rootMapConceptKey;

        const map = await courseService.getMapByConcept(compositeMap.id, targetConceptKey);
        if (!map) {
          if (!conceptKey) throw new Error('No root map found');
          // Child map hasn't been generated yet — load root node labels for context.
          const parentNodeLabels = await courseService.getRootNodeLabels(
            compositeMap.id,
            compositeMap.rootMapConceptKey,
          );
          if (cancelled) return;
          setState({
            status: 'child-map-missing',
            header,
            compositeMapId: compositeMap.id,
            rootMapConceptKey: compositeMap.rootMapConceptKey,
            parentNodeLabels,
          });
          return;
        }

        if (cancelled) return;

        const loadedCourse: LoadedCourse = {
          ...header,
          compositeMapId: compositeMap.id,
          mapId: map.mapId,
          rootMapConceptKey: compositeMap.rootMapConceptKey,
          nodes: map.nodes,
          edges: map.edges,
        };
        setState({ status: 'loaded', course: loadedCourse });

        const sub = courseService.observeMapNodes(compositeMap.id, map.mapId, (nodes) => {
          if (cancelled) return;
          setState((prev) => (prev.status === 'loaded' ? { ...prev, course: { ...prev.course, nodes } } : prev));
        });
        unsubscribe = sub.unsubscribe;
      } catch (err: any) {
        if (!cancelled) setState({ status: 'error', error: err.message || 'Failed to load course' });
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [courseId, conceptKey, refreshKey]);

  return { state, refresh };
}
