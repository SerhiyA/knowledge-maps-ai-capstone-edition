import { useCallback, useEffect, useRef, useState } from 'react';
import { agenticPipelineService } from '@/services/agenticPipeline';
import type { useAgenticPipeline } from './useAgenticPipeline';
import type { useLoadCourse } from './useLoadCourse';

type Pipeline = ReturnType<typeof useAgenticPipeline>;
type LoadedCourseHook = ReturnType<typeof useLoadCourse>;

interface PendingArticleRefinement {
  nodeId: string;
  nodeConceptKey: string;
  nodeLabel: string;
}

interface SelectedNode {
  id: number;
  label: string;
  description: string;
}

interface UseArticleActionsArgs {
  pipeline: Pipeline;
  loadedCourse: LoadedCourseHook;
}

export function useArticleActions({ pipeline, loadedCourse }: UseArticleActionsArgs) {
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [pendingArticleRefinement, setPendingArticleRefinement] = useState<PendingArticleRefinement | null>(null);
  const articleSessionRef = useRef<string | null>(null);

  // Watch for batch completion to clear isBatchRunning
  useEffect(() => {
    if (!isBatchRunning) return;
    const last = pipeline.messages[pipeline.messages.length - 1];
    if (last && last.agentName === 'BatchArticleGenerator' && last.content.startsWith('Batch complete:')) {
      setIsBatchRunning(false);
    }
  }, [pipeline.messages, isBatchRunning]);

  const getOrCreateSessionId = useCallback(async (): Promise<string> => {
    if (pipeline.sessionId) return pipeline.sessionId;
    if (articleSessionRef.current) return articleSessionRef.current;

    const sessionId = await agenticPipelineService.createSession({
      threadId: `article_${Date.now()}`,
      userId: 'local',
      courseId: loadedCourse.course?.courseId,
    });
    articleSessionRef.current = sessionId;
    pipeline.attachToSession(sessionId);
    return sessionId;
  }, [pipeline.sessionId, pipeline.attachToSession, loadedCourse.course?.courseId]);

  const handleGenerateArticle = useCallback(async (node: SelectedNode) => {
    pipeline.addLocalMessage('user', `Generate Article for "${node.label}"`);
    const courseData = loadedCourse.course;
    if (!courseData) {
      pipeline.addLocalMessage('assistant', 'Please save the course first before generating articles.', 'ArticleGenerator');
      return;
    }
    const dbNode = courseData.nodes.find((n) => n.label === node.label);
    if (!dbNode) {
      pipeline.addLocalMessage('system', `Node "${node.label}" not found in course data.`, 'ArticleGenerator');
      return;
    }

    try {
      const sessionId = await getOrCreateSessionId();
      await agenticPipelineService.generateArticle({
        courseId: courseData.courseId,
        compositeMapId: courseData.compositeMapId,
        nodeId: dbNode.id,
        nodeConceptKey: dbNode.conceptKey,
        sessionId,
      });
      setPendingArticleRefinement({
        nodeId: dbNode.id,
        nodeConceptKey: dbNode.conceptKey,
        nodeLabel: node.label,
      });
    } catch (err: any) {
      pipeline.addLocalMessage('system', `Failed to start article generation: ${err.message || 'Unknown error'}`, 'ArticleGenerator');
    }
  }, [loadedCourse.course, pipeline, getOrCreateSessionId]);

  const handleGenerateAll = useCallback(async (mode: 'skip' | 'overwrite') => {
    const courseData = loadedCourse.course;
    if (!courseData || !courseData.mapId) {
      pipeline.addLocalMessage('system', 'Course data not available. Please save the course first.', 'BatchArticleGenerator');
      return;
    }

    setIsBatchRunning(true);
    pipeline.addLocalMessage('user', mode === 'skip' ? 'Generate articles for empty nodes' : 'Regenerate all articles');

    try {
      const sessionId = await getOrCreateSessionId();
      await agenticPipelineService.generateAllArticles({
        courseId: courseData.courseId,
        compositeMapId: courseData.compositeMapId,
        mapId: courseData.mapId,
        sessionId,
        mode,
      });
      // Safety fallback: clear batch state after 2 minutes in case completion message is missed.
      setTimeout(() => setIsBatchRunning(false), 120000);
    } catch (err: any) {
      pipeline.addLocalMessage('system', `Failed to start batch generation: ${err.message || 'Unknown error'}`, 'BatchArticleGenerator');
      setIsBatchRunning(false);
    }
  }, [loadedCourse.course, pipeline, getOrCreateSessionId]);

  const tryArticleRefinement = useCallback(async (message: string): Promise<boolean> => {
    if (!pendingArticleRefinement || !loadedCourse.course) return false;

    pipeline.addLocalMessage('user', message);
    try {
      const sessionId = await getOrCreateSessionId();
      await agenticPipelineService.generateArticle({
        courseId: loadedCourse.course.courseId,
        compositeMapId: loadedCourse.course.compositeMapId,
        nodeId: pendingArticleRefinement.nodeId,
        nodeConceptKey: pendingArticleRefinement.nodeConceptKey,
        sessionId,
        refinementInstructions: message,
      });
    } catch (err: any) {
      pipeline.addLocalMessage('system', `Failed to refine article: ${err.message || 'Unknown error'}`, 'ArticleGenerator');
    }
    return true;
  }, [pendingArticleRefinement, loadedCourse.course, pipeline, getOrCreateSessionId]);

  const resetArticleState = useCallback(() => {
    setPendingArticleRefinement(null);
    articleSessionRef.current = null;
  }, []);

  return {
    isBatchRunning,
    handleGenerateArticle,
    handleGenerateAll,
    tryArticleRefinement,
    resetArticleState,
  };
}
