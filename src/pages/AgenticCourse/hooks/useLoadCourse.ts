import { useCallback, useEffect, useState } from 'react';
import { courseService } from '@/services/course';
import type { LoadedMapNode, LoadedMapEdge } from '@/services/course';

export interface LoadedCourse {
  courseId: string;
  courseName: string;
  compositeMapId: string;
  mapId: string;
  rootMapConceptKey: string;
  vectorStoreId: string | null;
  nodes: LoadedMapNode[];
  edges: LoadedMapEdge[];
  parentNodeLabels?: string[];
}

interface UseLoadCourseResult {
  course: LoadedCourse | null;
  isLoading: boolean;
  error: string | null;
  mapNotFound: boolean;
  refresh: () => void;
}

export function useLoadCourse(courseId: string | undefined, conceptKey?: string): UseLoadCourseResult {
  const [course, setCourse] = useState<LoadedCourse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapNotFound, setMapNotFound] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    if (!courseId) return;

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    setIsLoading(true);
    setError(null);
    setMapNotFound(false);

    (async () => {
      try {
        const courseData = await courseService.getCourse(courseId);
        if (!courseData || cancelled) return;
        const courseName = (courseData as any).name as string;
        const vectorStoreId = (courseData as any).vectorStoreId ?? null;

        const compositeMaps = await courseService.listCompositeMapsForCourse(courseId);
        if (compositeMaps.length === 0) {
          if (!cancelled) {
            setCourse({
              courseId,
              courseName,
              compositeMapId: '',
              mapId: '',
              rootMapConceptKey: '',
              vectorStoreId,
              nodes: [],
              edges: [],
            });
            setMapNotFound(true);
          }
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
          if (!cancelled) {
            setMapNotFound(true);
            setCourse({
              courseId,
              courseName,
              compositeMapId: compositeMap.id,
              mapId: '',
              rootMapConceptKey: compositeMap.rootMapConceptKey,
              vectorStoreId,
              nodes: [],
              edges: [],
              parentNodeLabels,
            });
          }
          return;
        }

        if (cancelled) return;

        setCourse({
          courseId,
          courseName,
          compositeMapId: compositeMap.id,
          mapId: map.mapId,
          rootMapConceptKey: compositeMap.rootMapConceptKey,
          vectorStoreId,
          nodes: map.nodes,
          edges: map.edges,
        });

        const sub = courseService.observeMapNodes(compositeMap.id, map.mapId, (nodes) => {
          if (cancelled) return;
          setCourse((prev) => (prev ? { ...prev, nodes } : prev));
        });
        unsubscribe = sub.unsubscribe;
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load course');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [courseId, conceptKey, refreshKey]);

  return { course, isLoading, error, mapNotFound, refresh };
}
