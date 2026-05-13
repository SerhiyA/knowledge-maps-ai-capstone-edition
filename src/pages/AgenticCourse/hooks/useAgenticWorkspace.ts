import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';
import type { MapValidation } from '../components/VerdictBadge';
import { findRootNodeId, parsePipelineMap } from '../components/mapFlowLayout';
import type { SelectedNode } from '../types';
import { buildMapFromCourse } from './buildMapFromCourse';
import { useAgenticPipeline } from './useAgenticPipeline';
import { useLoadCourse } from './useLoadCourse';
import { useCourseCreation } from './useCourseCreation';
import { useNodeSidebarSelection } from './useNodeSidebarSelection';
import { usePdfSidebar } from './usePdfSidebar';
import { useArticleActions } from './useArticleActions';
import { useSaveMap } from './useSaveMap';
import { useSelectedNodeArticle } from './useSelectedNodeArticle';
import { useChildMapPrepopulation } from './useChildMapPrepopulation';
import type { ChildMapRouteState } from './useChildMapPrepopulation';
import { useMapRevisionSession } from './useMapRevisionSession';
import { useApplyRevision } from './useApplyRevision';
import { useMapSaveProps } from './useMapSaveProps';
import { useSessionReattach } from './useSessionReattach';

export type { ChildMapRouteState };

interface UseAgenticWorkspaceArgs {
  courseId?: string;
  conceptKey?: string;
  routeState: ChildMapRouteState | null;
  navigate: NavigateFunction;
}

export function useAgenticWorkspace({ courseId, conceptKey, routeState, navigate }: UseAgenticWorkspaceArgs) {
  const pipeline = useAgenticPipeline();
  const loadedCourse = useLoadCourse(courseId, conceptKey);
  const loadState = loadedCourse.state;

  const creation = useCourseCreation({ courseId, conceptKey, pipeline, navigate });
  const sidebarSel = useNodeSidebarSelection();
  const articles = useArticleActions({ pipeline, loadedCourse });

  const effectiveCourseId = courseId || creation.createdCourseId;

  const { hasResolved: reattachResolved } = useSessionReattach({
    courseId: effectiveCourseId ?? undefined,
    conceptKey,
    attachToSession: pipeline.attachToSession,
    hasActiveSession: !!pipeline.sessionId,
  });

  const revisionSession = useMapRevisionSession({
    courseId: effectiveCourseId ?? undefined,
    attachToSession: pipeline.attachToSession,
  });
  const pdf = usePdfSidebar({ effectiveCourseId });
  const saveMap = useSaveMap({
    pipeline,
    loadedCourse,
    courseId,
    createdCourseId: creation.createdCourseId,
    conceptKey,
    uploadedAssetPaths: creation.uploadedAssetPaths,
    navigate,
  });

  useChildMapPrepopulation({ courseId, conceptKey, routeState, pipeline, loadedCourse, reattachResolved });

  const onApplied = useCallback(() => {
    loadedCourse.refresh();
    pipeline.reset();
    revisionSession.reset();
  }, [loadedCourse.refresh, pipeline.reset, revisionSession.reset]);

  const applyHook = useApplyRevision({ onApplied, sessionId: pipeline.sessionId });

  const selectedArticle = useSelectedNodeArticle({
    loadedCourse,
    selectedNode: sidebarSel.selectedNode,
    sidebarOpen: sidebarSel.sidebarOpen,
  });

  const [mobileTab, setMobileTab] = useState('chat');

  // Auto-switch to map tab on mobile when generation completes.
  useEffect(() => {
    if (pipeline.status === 'completed' && pipeline.resultMapJson) setMobileTab('map');
  }, [pipeline.status, pipeline.resultMapJson]);

  const loadedCourseCompositeMapId = loadState.status === 'loaded' ? loadState.course.compositeMapId : undefined;

  // Sidebar state is the SOLE signal of context: open + READY article = article mode;
  // anything else = map mode. This rule survives reloads because it depends only on
  // current UI state, not on transient React caches.
  const articleSidebarReady =
    sidebarSel.sidebarOpen
    && !!sidebarSel.selectedNode
    && selectedArticle.articleState.status === 'ready';

  const handleSendMessage = useCallback(async (message: string) => {
    if (pipeline.status === 'running') return;

    // Article context — sidebar open with a READY article. All other cases fall through
    // to map context.
    if (articleSidebarReady && sidebarSel.selectedNode) {
      if (await articles.refineArticleForNode(sidebarSel.selectedNode, message)) return;
    }

    // Story A: completed map + transient session → route to revision instead of continue.
    if (pipeline.status === 'completed' && pipeline.resultMapJson && effectiveCourseId) {
      pipeline.reviseMap({
        courseId: effectiveCourseId,
        instruction: message,
        parentConceptKey: conceptKey || undefined,
        compositeMapId: loadedCourseCompositeMapId,
      });
      return;
    }

    // Story B: saved-map edit — obtain/reuse a revision session, then revise.
    const loadedMapId = loadState.status === 'loaded' ? loadState.course.mapId : null;
    if (loadedMapId && effectiveCourseId) {
      const revisionSessionId = await revisionSession.getOrCreateSessionFor(loadedMapId);
      pipeline.reviseMap({
        sessionIdOverride: revisionSessionId,
        courseId: effectiveCourseId,
        instruction: message,
        mapId: loadedMapId,
        compositeMapId: loadedCourseCompositeMapId,
      });
      return;
    }

    if (pipeline.sessionId) {
      pipeline.continuePipeline(message);
      return;
    }

    if (!effectiveCourseId) return;
    pipeline.startFreeFormChat({
      courseId: effectiveCourseId,
      topic: message,
      parentConceptKey: conceptKey || undefined,
      compositeMapId: loadedCourseCompositeMapId,
    });
  }, [articles, pipeline, effectiveCourseId, conceptKey, loadedCourseCompositeMapId, loadState, revisionSession, articleSidebarReady, sidebarSel.selectedNode]);

  const handleReset = useCallback(() => {
    pipeline.reset();
    setMobileTab('chat');
    articles.resetArticleState();
  }, [pipeline, articles]);

  const handleGenerateChildMap = useCallback((node: SelectedNode) => {
    sidebarSel.setSidebarOpen(false);
    const conceptKeyForNode = encodeURIComponent(nodeLabelToConceptKey(node.label));
    if (courseId && loadState.status === 'loaded') {
      navigate(`/agentic-course/course/${courseId}/${conceptKeyForNode}`);
    } else {
      const firstUserMessage = pipeline.messages.find((m) => m.role === 'user');
      navigate(`/agentic-course/${conceptKeyForNode}`, {
        state: {
          parentNode: { label: node.label, description: node.description },
          parentTopic: firstUserMessage?.content,
        } satisfies ChildMapRouteState,
      });
    }
  }, [navigate, courseId, loadState, pipeline.messages, sidebarSel]);

  const handleExploreChildMap = useCallback((node: SelectedNode) => {
    sidebarSel.setSidebarOpen(false);
    const conceptKeyForNode = encodeURIComponent(nodeLabelToConceptKey(node.label));
    if (courseId) {
      navigate(`/agentic-course/course/${courseId}/${conceptKeyForNode}`);
    } else {
      navigate(`/agentic-course/${conceptKeyForNode}`);
    }
  }, [navigate, courseId, sidebarSel]);

  // ─── Derived state ───────────────────────────────────────────────

  const nodeStatuses = useMemo(() => {
    if (loadState.status !== 'loaded') return undefined;
    return Object.fromEntries(
      loadState.course.nodes.map((n) => [n.conceptKey, { articleStatus: n.articleStatus, childMapStatus: n.childMapStatus }]),
    );
  }, [loadState]);

  const courseMap = useMemo(
    () => (loadState.status === 'loaded' ? buildMapFromCourse(loadState.course) : null),
    [loadState],
  );
  const pipelineMap = useMemo(() => parsePipelineMap(pipeline.resultMapJson), [pipeline.resultMapJson]);
  const revisionDraftActive =
    loadState.status === 'loaded' && !!pipeline.resultMapJson && !!pipeline.sessionId;
  const mapData = revisionDraftActive ? (pipelineMap ?? courseMap) : (courseMap ?? pipelineMap);

  const validation: MapValidation | null = useMemo(() => {
    if (!pipeline.resultValidationJson) return null;
    try { return JSON.parse(pipeline.resultValidationJson); } catch { return null; }
  }, [pipeline.resultValidationJson]);

  const isViewingExistingMap = loadState.status === 'loaded';
  // The validation badge already communicates verdict (PASS/PATCH/REJECT_*); the user
  // gets to decide whether to keep a sub-par map. Gating on verdict left them stuck
  // when the pipeline couldn't converge — the map was visible but unsaveable.
  const canSaveTransient = !isViewingExistingMap && !!pipeline.resultMapJson;
  const showGenerateAll = loadState.status === 'loaded';

  const selectedDbNode = selectedArticle.selectedDbNode;
  const rootNodeId = useMemo(() => (mapData ? findRootNodeId(mapData) : null), [mapData]);
  const isRootNode = sidebarSel.selectedNode?.id === rootNodeId;
  const hasChildMap = selectedDbNode?.childMapStatus === 'READY';

  // ─── Prop bundles ────────────────────────────────────────────────

  const loadedMapId = loadState.status === 'loaded' ? loadState.course.mapId : null;
  const loadedCompositeMapId = loadState.status === 'loaded' ? loadState.course.compositeMapId : null;

  const saveProps = useMapSaveProps({
    mapData,
    revisionDraftActive,
    loadedMapId,
    loadedCompositeMapId,
    applyHook,
    pipeline,
    revisionSession,
    canSaveTransient,
    isChildMapSave: saveMap.isChildMapSave,
    saveMap,
  });

  const map = {
    map: mapData,
    validation,
    nodeStatuses,
    onNodeClick: sidebarSel.handleNodeClick,
    save: saveProps,
    generateAll: showGenerateAll
      ? {
          isBatchRunning: articles.isBatchRunning,
          onGenerateAll: articles.handleGenerateAll,
        }
      : undefined,
  };

  // Composer is disabled when the sidebar is open with a selected node but no READY
  // article — chat has no actionable target in that state. (When the sidebar is closed,
  // we're in map context and the composer is enabled.)
  const composerDisabled =
    sidebarSel.sidebarOpen
    && !!sidebarSel.selectedNode
    && selectedArticle.articleState.status !== 'ready';

  const chat = {
    messages: pipeline.messages,
    status: pipeline.status,
    hasSession: !!pipeline.sessionId,
    onSendMessage: handleSendMessage,
    onReset: handleReset,
    attachedFiles: pipeline.attachedFiles,
    onAttachFile: pipeline.attachFile,
    onRemoveFile: pipeline.removeFile,
    hideAttachment: !conceptKey,
    composerDisabled,
  };

  const modal = {
    open: creation.showCreateModal,
    onCancel: () => navigate(-1),
    onSubmit: creation.handleCreateCourse,
    isSubmitting: creation.isCreating,
    creationPhase: creation.creationPhase,
  };

  const sidebar = {
    node: sidebarSel.selectedNode,
    open: sidebarSel.sidebarOpen,
    onOpenChange: sidebarSel.setSidebarOpen,
    articleState: selectedArticle.articleState,
    hasChildMap,
    isRootNode,
    onGenerateArticle: articles.handleGenerateArticle,
    onGenerateChildMap: handleGenerateChildMap,
    onExploreChildMap: handleExploreChildMap,
    onCitationClick: pdf.handleCitationClick,
  };

  return {
    map,
    chat,
    modal,
    sidebar,
    pdfSidebar: pdf.pdfSidebarProps,
    mobileTab,
    setMobileTab,
    revisionDraftActive,
    isCourseLoading: loadState.status === 'loading',
    courseError: loadState.status === 'error' ? loadState.error : null,
    applyDialog: {
      preview: applyHook.preview,
      isApplying: applyHook.isLoading,
      error: applyHook.error,
      onConfirm: applyHook.confirmApply,
      onCancel: applyHook.cancelApply,
    },
  };
}
