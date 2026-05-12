import { useCallback, useState } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { courseService } from '@/services/course';
import { agenticPipelineService } from '@/services/agenticPipeline';
import type { MapData } from '../components/mapFlowLayout';
import type { useAgenticPipeline } from './useAgenticPipeline';
import type { useLoadCourse } from './useLoadCourse';

type Pipeline = ReturnType<typeof useAgenticPipeline>;
type LoadedCourseHook = ReturnType<typeof useLoadCourse>;

interface UseSaveMapArgs {
  pipeline: Pipeline;
  loadedCourse: LoadedCourseHook;
  courseId?: string;
  createdCourseId: string | null;
  conceptKey?: string;
  uploadedAssetPaths: string[];
  navigate: NavigateFunction;
}

export function useSaveMap({
  pipeline,
  loadedCourse,
  courseId,
  createdCourseId,
  conceptKey,
  uploadedAssetPaths,
  navigate,
}: UseSaveMapArgs) {
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hasSaved, setHasSaved] = useState(false);

  const isChildMapSave = loadedCourse.state.status === 'child-map-missing' && !!conceptKey;

  const handleSaveMap = useCallback(async (map: MapData) => {
    if (hasSaved) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      if (loadedCourse.state.status === 'child-map-missing' && conceptKey) {
        await courseService.saveChildMap({
          compositeMapId: loadedCourse.state.compositeMapId,
          parentNodeConceptKey: conceptKey,
          nodes: map.nodes,
          edges: map.edges,
        });
        setHasSaved(true);
        loadedCourse.refresh();
      } else {
        const effectiveCourseId = courseId || createdCourseId;
        if (!effectiveCourseId) throw new Error('Course id missing');
        await courseService.saveRootMap({
          courseId: effectiveCourseId,
          nodes: map.nodes,
          edges: map.edges,
          sessionId: pipeline.sessionId,
          assetPaths: uploadedAssetPaths,
        });
        setHasSaved(true);
        loadedCourse.refresh();
        navigate(`/agentic-course/course/${effectiveCourseId}`, { replace: true });
      }
      if (pipeline.sessionId) {
        agenticPipelineService.markSessionConsumed(pipeline.sessionId).catch(() => {
          // Best effort — if this fails the user can manually click New to reset.
        });
      }
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save');
    } finally {
      setIsSaving(false);
    }
  }, [
    hasSaved,
    loadedCourse.state,
    loadedCourse.refresh,
    conceptKey,
    courseId,
    createdCourseId,
    pipeline.sessionId,
    uploadedAssetPaths,
    navigate,
  ]);

  return { isSaving, saveError, hasSaved, isChildMapSave, handleSaveMap };
}
