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

  const creation = useCourseCreation({ courseId, conceptKey, pipeline });
  const sidebarSel = useNodeSidebarSelection();
  const articles = useArticleActions({ pipeline, loadedCourse });

  const effectiveCourseId = courseId || creation.createdCourseId;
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

  useChildMapPrepopulation({ courseId, conceptKey, routeState, pipeline, loadedCourse });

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

  const handleSendMessage = useCallback(async (message: string) => {
    if (pipeline.status === 'running') return;

    if (await articles.tryArticleRefinement(message)) return;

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
  }, [articles, pipeline, effectiveCourseId, conceptKey, loadedCourseCompositeMapId]);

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
  const mapData = courseMap ?? pipelineMap;

  const validation: MapValidation | null = useMemo(() => {
    if (!pipeline.resultValidationJson) return null;
    try { return JSON.parse(pipeline.resultValidationJson); } catch { return null; }
  }, [pipeline.resultValidationJson]);

  const isViewingExistingMap = loadState.status === 'loaded';
  const canSave = !isViewingExistingMap && (validation?.verdict === 'PASS' || validation?.verdict === 'PATCH');
  const showGenerateAll = loadState.status === 'loaded';

  const selectedDbNode = selectedArticle.selectedDbNode;
  const rootNodeId = useMemo(() => (mapData ? findRootNodeId(mapData) : null), [mapData]);
  const isRootNode = sidebarSel.selectedNode?.id === rootNodeId;
  const hasChildMap = selectedDbNode?.childMapStatus === 'READY';

  // ─── Prop bundles ────────────────────────────────────────────────

  const map = {
    map: mapData,
    validation,
    nodeStatuses,
    onNodeClick: sidebarSel.handleNodeClick,
    save: canSave
      ? {
          label: saveMap.isChildMapSave ? 'Save Child Map' : 'Save as Course',
          isSaving: saveMap.isSaving,
          error: saveMap.saveError,
          onSave: () => mapData && saveMap.handleSaveMap(mapData),
        }
      : undefined,
    generateAll: showGenerateAll
      ? {
          isBatchRunning: articles.isBatchRunning,
          onGenerateAll: articles.handleGenerateAll,
        }
      : undefined,
  };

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
  };

  const modal = {
    open: creation.showCreateModal,
    onCancel: () => navigate(-1),
    onSubmit: creation.handleCreateCourse,
    isSubmitting: creation.isCreating,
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
    isCourseLoading: loadState.status === 'loading',
    courseError: loadState.status === 'error' ? loadState.error : null,
  };
}
