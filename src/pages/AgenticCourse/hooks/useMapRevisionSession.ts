import { useCallback, useRef } from 'react';
import { agenticPipelineService } from '@/services/agenticPipeline';

interface UseMapRevisionSessionArgs {
  courseId: string | undefined;
  attachToSession: (sessionId: string) => void;
}

export function useMapRevisionSession({ courseId, attachToSession }: UseMapRevisionSessionArgs) {
  // One cached session per mapId. Child-map revisions don't reuse the root map's session.
  const sessionByMapId = useRef<Map<string, string>>(new Map());

  const getOrCreateSessionFor = useCallback(async (mapId: string): Promise<string> => {
    const cached = sessionByMapId.current.get(mapId);
    if (cached) return cached;
    const sessionId = await agenticPipelineService.createSession({
      threadId: `rev_${mapId}_${Date.now()}`,
      userId: 'local',
      courseId,
    });
    sessionByMapId.current.set(mapId, sessionId);
    attachToSession(sessionId);
    return sessionId;
  }, [courseId, attachToSession]);

  const reset = useCallback(() => {
    sessionByMapId.current.clear();
  }, []);

  return { getOrCreateSessionFor, reset };
}
