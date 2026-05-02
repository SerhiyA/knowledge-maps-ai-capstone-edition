import { useCallback, useState } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { courseService } from '@/services/course';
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

  const isChildMapSave =
    !!loadedCourse.course?.compositeMapId && !!conceptKey && loadedCourse.mapNotFound;

  const handleSaveMap = useCallback(async (mapJson: string) => {
    if (!mapJson) return;
    let parsed: { nodes: any[]; edges: any[] } | null = null;
    try { parsed = JSON.parse(mapJson); } catch { /* ignore */ }
    if (!parsed) return;

    setIsSaving(true);
    setSaveError(null);

    try {
      if (loadedCourse.course?.compositeMapId && conceptKey && loadedCourse.mapNotFound) {
        await courseService.saveChildMap({
          compositeMapId: loadedCourse.course.compositeMapId,
          parentNodeConceptKey: conceptKey,
          nodes: parsed.nodes,
          edges: parsed.edges,
        });
        loadedCourse.refresh();
      } else {
        const effectiveCourseId = courseId || createdCourseId;
        if (!effectiveCourseId) throw new Error('Course id missing');
        await courseService.saveRootMap({
          courseId: effectiveCourseId,
          nodes: parsed.nodes,
          edges: parsed.edges,
          sessionId: pipeline.sessionId,
          assetPaths: uploadedAssetPaths,
        });
        navigate(`/agentic-course/course/${effectiveCourseId}`, { replace: true });
      }
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save');
    } finally {
      setIsSaving(false);
    }
  }, [
    loadedCourse.course,
    loadedCourse.mapNotFound,
    loadedCourse.refresh,
    conceptKey,
    courseId,
    createdCourseId,
    pipeline.sessionId,
    uploadedAssetPaths,
    navigate,
  ]);

  return { isSaving, saveError, isChildMapSave, handleSaveMap };
}
