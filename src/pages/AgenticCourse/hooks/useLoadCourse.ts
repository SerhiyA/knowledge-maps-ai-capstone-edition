import { useState, useEffect } from 'react';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../../amplify/data/resource';
import { fetchAllPaginatedData } from '@/utils/fetchAllPaginatedData';

const client = generateClient<Schema>();

interface LoadedNode {
  id: string;
  conceptKey: string;
  label: string;
  description: string;
  articleStatus: string;
  childMapStatus: string;
  mapId: string;
  compositeMapId: string;
}

interface LoadedEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

interface LoadedCourse {
  courseId: string;
  courseName: string;
  compositeMapId: string;
  mapId: string;
  rootMapConceptKey: string;
  vectorStoreId: string | null;
  nodes: LoadedNode[];
  edges: LoadedEdge[];
  parentNodeLabels?: string[];
}

export function useLoadCourse(courseId: string | undefined, conceptKey?: string) {
  const [course, setCourse] = useState<LoadedCourse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapNotFound, setMapNotFound] = useState(false);

  useEffect(() => {
    if (!courseId) return;

    let cancelled = false;
    let nodeSub: any = null;
    setIsLoading(true);
    setError(null);
    setMapNotFound(false);

    (async () => {
      try {
        // 1. Fetch course
        const { data: courseData } = await client.models.Course.get({ id: courseId });
        if (!courseData || cancelled) return;

        // 2. Fetch first composite map
        const compositeMaps = await fetchAllPaginatedData(
          client, 'CompositeMap',
          { filter: { courseId: { eq: courseId } } },
        );
        if (compositeMaps.length === 0) {
          // Course exists but no map yet (pipeline still running)
          if (!cancelled) {
            setCourse({
              courseId,
              courseName: (courseData as any).name,
              compositeMapId: '',
              mapId: '',
              rootMapConceptKey: '',
              vectorStoreId: (courseData as any).vectorStoreId || null,
              nodes: [],
              edges: [],
            });
            setMapNotFound(true);
          }
          return;
        }
        const compositeMap = compositeMaps[0] as any;

        // 3. Fetch the target map (root or child by conceptKey)
        const targetConceptKey = conceptKey || compositeMap.rootMapConceptKey;
        const maps = await fetchAllPaginatedData(client, 'Map', {
          filter: {
            and: [
              { compositeMapId: { eq: compositeMap.id } },
              { conceptKey: { eq: targetConceptKey } },
            ],
          },
          selectionSet: ['nodes.*', 'edges.*', 'id', 'conceptKey', 'compositeMapId', 'status'],
        });
        if (maps.length === 0) {
          if (conceptKey) {
            // Child map doesn't exist yet — load root map nodes for parent context
            let parentNodeLabels: string[] = [];
            const rootMaps = await fetchAllPaginatedData(client, 'Map', {
              filter: {
                and: [
                  { compositeMapId: { eq: compositeMap.id } },
                  { conceptKey: { eq: compositeMap.rootMapConceptKey } },
                ],
              },
              selectionSet: ['nodes.*', 'id'],
            });
            if (rootMaps.length > 0) {
              parentNodeLabels = ((rootMaps[0] as any).nodes || []).map((n: any) => n.label);
            }

            if (!cancelled) {
              setMapNotFound(true);
              setCourse({
                courseId,
                courseName: (courseData as any).name,
                compositeMapId: compositeMap.id,
                mapId: '',
                rootMapConceptKey: compositeMap.rootMapConceptKey,
                vectorStoreId: (courseData as any).vectorStoreId || null,
                nodes: [],
                edges: [],
                parentNodeLabels,
              });
            }
            return;
          }
          throw new Error('No root map found');
        }
        const map = maps[0] as any;

        if (cancelled) return;

        setCourse({
          courseId,
          courseName: (courseData as any).name,
          compositeMapId: compositeMap.id,
          mapId: map.id,
          rootMapConceptKey: compositeMap.rootMapConceptKey,
          vectorStoreId: (courseData as any).vectorStoreId || null,
          nodes: (map.nodes || []).map((n: any) => ({
            id: n.id,
            conceptKey: n.conceptKey,
            label: n.label,
            description: n.description || '',
            articleStatus: n.articleStatus || 'EMPTY',
            childMapStatus: n.childMapStatus || 'EMPTY',
            mapId: n.mapId,
            compositeMapId: n.compositeMapId,
          })),
          edges: (map.edges || []).map((e: any) => ({
            id: e.id,
            from: e.from,
            to: e.to,
            label: e.label,
          })),
        });

        // Subscribe to node status changes for real-time updates
        nodeSub = (client.models.Node as any).observeQuery({
          filter: {
            and: [
              { compositeMapId: { eq: compositeMap.id } },
              { mapId: { eq: map.id } },
            ],
          },
        }).subscribe({
          next: ({ items }: any) => {
            if (cancelled || !items) return;
            setCourse((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                nodes: items.map((n: any) => ({
                  id: n.id,
                  conceptKey: n.conceptKey,
                  label: n.label,
                  description: n.description || '',
                  articleStatus: n.articleStatus || 'EMPTY',
                  childMapStatus: n.childMapStatus || 'EMPTY',
                  mapId: n.mapId,
                  compositeMapId: n.compositeMapId,
                })),
              };
            });
          },
        });
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load course');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      nodeSub?.unsubscribe();
    };
  }, [courseId, conceptKey]);

  return { course, isLoading, error, mapNotFound };
}
