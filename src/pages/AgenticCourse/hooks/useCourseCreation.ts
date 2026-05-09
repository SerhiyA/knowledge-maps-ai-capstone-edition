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

export function useCourseCreation({ courseId, conceptKey, pipeline, navigate }: UseCourseCreationArgs) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createdCourseId, setCreatedCourseId] = useState<string | null>(null);
  const [uploadedAssetPaths, setUploadedAssetPaths] = useState<string[]>([]);

  // Show create modal for new courses (not child maps, not existing courses)
  useEffect(() => {
    if (!courseId && !conceptKey && !pipeline.sessionId) setShowCreateModal(true);
  }, [courseId, conceptKey, pipeline.sessionId]);

  const handleCreateCourse = useCallback(async (data: CourseBriefData) => {
    setIsCreating(true);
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

      const uploadedPaths = data.files.length > 0
        ? await courseService.uploadAssets(newCourseId, data.files)
        : [];

      setCreatedCourseId(newCourseId);
      navigate(`/agentic-course/course/${newCourseId}`, { replace: true });
      setUploadedAssetPaths(uploadedPaths);
      setShowCreateModal(false);

      pipeline.addLocalMessage('system', `Creating concept map for "${data.name}"...`, 'System');
      pipeline.startNewCourse({
        courseId: newCourseId,
        topic: data.name,
        courseDescription: data.description,
        focusAreas: data.focusAreas,
        audienceInfo: data.audienceInfo,
        assetPaths: uploadedPaths.length > 0 ? uploadedPaths : undefined,
      });
    } catch (err: any) {
      log.error('Failed to create course:', err);
    } finally {
      setIsCreating(false);
    }
  }, [pipeline, navigate]);

  const hideCreateModal = useCallback(() => setShowCreateModal(false), []);

  return {
    showCreateModal,
    hideCreateModal,
    isCreating,
    createdCourseId,
    uploadedAssetPaths,
    handleCreateCourse,
  };
}
