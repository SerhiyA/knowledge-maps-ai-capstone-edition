import { useCallback, useEffect, useRef, useState } from 'react';
import { agenticPipelineService } from '@/services/agenticPipeline';
import type { SelectedNode } from '../types';
import type { useAgenticPipeline } from './useAgenticPipeline';
import type { useLoadCourse } from './useLoadCourse';

type Pipeline = ReturnType<typeof useAgenticPipeline>;
type LoadedCourseHook = ReturnType<typeof useLoadCourse>;

interface PendingArticleRefinement {
  nodeId: string;
  nodeConceptKey: string;
  nodeLabel: string;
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

  const loadedCourseId = loadedCourse.state.status === 'loaded' ? loadedCourse.state.course.courseId : undefined;

  const getOrCreateSessionId = useCallback(async (): Promise<string> => {
    if (pipeline.sessionId) return pipeline.sessionId;
    if (articleSessionRef.current) return articleSessionRef.current;

    const sessionId = await agenticPipelineService.createSession({
      threadId: `article_${Date.now()}`,
      userId: 'local',
      courseId: loadedCourseId,
    });
    articleSessionRef.current = sessionId;
    pipeline.attachToSession(sessionId);
    return sessionId;
  }, [pipeline.sessionId, pipeline.attachToSession, loadedCourseId]);

  const handleGenerateArticle = useCallback(async (node: SelectedNode) => {
    pipeline.addLocalMessage('user', `Generate Article for "${node.label}"`);
    if (loadedCourse.state.status !== 'loaded') {
      pipeline.addLocalMessage('assistant', 'Please save the course first before generating articles.', 'ArticleGenerator');
      return;
    }
    const courseData = loadedCourse.state.course;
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
  }, [loadedCourse.state, pipeline, getOrCreateSessionId]);

  const handleGenerateAll = useCallback(async (mode: 'skip' | 'overwrite') => {
    if (loadedCourse.state.status !== 'loaded') {
      pipeline.addLocalMessage('system', 'Course data not available. Please save the course first.', 'BatchArticleGenerator');
      return;
    }
    const courseData = loadedCourse.state.course;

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
  }, [loadedCourse.state, pipeline, getOrCreateSessionId]);

  const tryArticleRefinement = useCallback(async (message: string): Promise<boolean> => {
    if (!pendingArticleRefinement || loadedCourse.state.status !== 'loaded') return false;
    const courseData = loadedCourse.state.course;

    pipeline.addLocalMessage('user', message);
    try {
      const sessionId = await getOrCreateSessionId();
      await agenticPipelineService.generateArticle({
        courseId: courseData.courseId,
        compositeMapId: courseData.compositeMapId,
        nodeId: pendingArticleRefinement.nodeId,
        nodeConceptKey: pendingArticleRefinement.nodeConceptKey,
        sessionId,
        refinementInstructions: message,
      });
    } catch (err: any) {
      pipeline.addLocalMessage('system', `Failed to refine article: ${err.message || 'Unknown error'}`, 'ArticleGenerator');
    }
    return true;
  }, [pendingArticleRefinement, loadedCourse.state, pipeline, getOrCreateSessionId]);

  /**
   * Route a chat message to article refinement for the given node, regardless of whether
   * `pendingArticleRefinement` is set. Used when the article sidebar is open — sidebar state
   * is the durable signal of "we're working on this article", surviving page reload.
   * Returns true on success (so caller can `if (await ...) return;`), false if course not loaded
   * or the node can't be resolved.
   */
  const refineArticleForNode = useCallback(async (node: SelectedNode, message: string): Promise<boolean> => {
    if (loadedCourse.state.status !== 'loaded') return false;
    const courseData = loadedCourse.state.course;
    const dbNode = courseData.nodes.find((n) => n.label === node.label);
    if (!dbNode) return false;

    pipeline.addLocalMessage('user', message);
    try {
      const sessionId = await getOrCreateSessionId();
      await agenticPipelineService.generateArticle({
        courseId: courseData.courseId,
        compositeMapId: courseData.compositeMapId,
        nodeId: dbNode.id,
        nodeConceptKey: dbNode.conceptKey,
        sessionId,
        refinementInstructions: message,
      });
      // Intentionally do NOT cache into pendingArticleRefinement. Article context is
      // governed entirely by sidebar state — once the user closes the sidebar, the next
      // chat message must route to map context, not stick to the last article.
    } catch (err: any) {
      pipeline.addLocalMessage('system', `Failed to refine article: ${err.message || 'Unknown error'}`, 'ArticleGenerator');
    }
    return true;
  }, [loadedCourse.state, pipeline, getOrCreateSessionId]);

  const resetArticleState = useCallback(() => {
    setPendingArticleRefinement(null);
    articleSessionRef.current = null;
  }, []);

  return {
    isBatchRunning,
    handleGenerateArticle,
    handleGenerateAll,
    tryArticleRefinement,
    refineArticleForNode,
    resetArticleState,
  };
}
