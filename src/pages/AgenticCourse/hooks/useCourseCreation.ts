import { useCallback, useEffect, useState } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { courseService } from '@/services/course';
import { authService } from '@/services/auth';
import { Logger } from '@/utils/client-logger';
import type { CourseBriefData } from '../components/CreateCourseModal';
import type { useAgenticPipeline } from './useAgenticPipeline';

const log = new Logger('useCourseCreation');

type Pipeline = ReturnType<typeof useAgenticPipeline>;

interface UseCourseCreationArgs {
  courseId?: string;
  conceptKey?: string;
  pipeline: Pipeline;
  navigate: NavigateFunction;
}

export type CreationPhase =
  | { kind: 'idle' }
  | { kind: 'creating' }
  | { kind: 'uploading'; completed: number; total: number }
  | { kind: 'starting' };

export function useCourseCreation({ courseId, conceptKey, pipeline, navigate }: UseCourseCreationArgs) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creationPhase, setCreationPhase] = useState<CreationPhase>({ kind: 'idle' });
  const [createdCourseId, setCreatedCourseId] = useState<string | null>(null);
  const [uploadedAssetPaths, setUploadedAssetPaths] = useState<string[]>([]);
  const isCreating = creationPhase.kind !== 'idle';

  // Show create modal for new courses (not child maps, not existing courses)
  useEffect(() => {
    if (!courseId && !conceptKey && !pipeline.sessionId) setShowCreateModal(true);
  }, [courseId, conceptKey, pipeline.sessionId]);

  const handleCreateCourse = useCallback(async (data: CourseBriefData) => {
    setCreationPhase({ kind: 'creating' });
    try {
      const userId = await authService.getCurrentUserId();
      const course = await courseService.createCourse({
        name: data.name,
        description: data.description,
        focusAreas: data.focusAreas,
        audienceInfo: data.audienceInfo,
        authorId: userId,
      });
      const newCourseId = (course as any).id as string;

      let uploadedPaths: string[] = [];
      if (data.files.length > 0) {
        setCreationPhase({ kind: 'uploading', completed: 0, total: data.files.length });
        uploadedPaths = await courseService.uploadAssets(newCourseId, data.files, {
          onProgress: (completed, total) =>
            setCreationPhase({ kind: 'uploading', completed, total }),
        });
      }

      setCreationPhase({ kind: 'starting' });
      setCreatedCourseId(newCourseId);
      navigate(`/agentic-course/course/${newCourseId}`, { replace: true });
      setUploadedAssetPaths(uploadedPaths);
      setShowCreateModal(false);

      pipeline.startNewCourse({
        courseId: newCourseId,
        topic: data.name,
        courseDescription: data.description,
        focusAreas: data.focusAreas,
        audienceInfo: data.audienceInfo,
        assetPaths: uploadedPaths.length > 0 ? uploadedPaths : undefined,
        ragMode: data.ragMode,
      });
    } catch (err: any) {
      log.error('Failed to create course:', err);
    } finally {
      setCreationPhase({ kind: 'idle' });
    }
  }, [pipeline, navigate]);

  const hideCreateModal = useCallback(() => setShowCreateModal(false), []);

  return {
    showCreateModal,
    hideCreateModal,
    isCreating,
    creationPhase,
    createdCourseId,
    uploadedAssetPaths,
    handleCreateCourse,
  };
}
