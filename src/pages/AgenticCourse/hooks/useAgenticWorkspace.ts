import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';
import type { MapValidation } from '../components/VerdictBadge';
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

interface SelectedNode {
  id: number;
  label: string;
  description: string;
}

interface UseAgenticWorkspaceArgs {
  courseId?: string;
  conceptKey?: string;
  routeState: ChildMapRouteState | null;
  navigate: NavigateFunction;
}

export function useAgenticWorkspace({ courseId, conceptKey, routeState, navigate }: UseAgenticWorkspaceArgs) {
  const pipeline = useAgenticPipeline();
  const loadedCourse = useLoadCourse(courseId, conceptKey);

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

  const handleSendMessage = useCallback(async (message: string) => {
    if (await articles.tryArticleRefinement(message)) return;

    if (pipeline.sessionId) {
      pipeline.continuePipeline(message);
      return;
    }

    if (!effectiveCourseId) return;
    pipeline.startPipeline({
      topic: message,
      courseId: effectiveCourseId,
      parentConceptKey: conceptKey || undefined,
      compositeMapId: loadedCourse.course?.compositeMapId || undefined,
    });
  }, [articles, pipeline, effectiveCourseId, conceptKey, loadedCourse.course?.compositeMapId]);

  const handleReset = useCallback(() => {
    pipeline.reset();
    setMobileTab('chat');
    articles.resetArticleState();
  }, [pipeline, articles]);

  const handleGenerateChildMap = useCallback((node: SelectedNode) => {
    sidebarSel.setSidebarOpen(false);
    const conceptKeyForNode = encodeURIComponent(nodeLabelToConceptKey(node.label));
    if (courseId && loadedCourse.course) {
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
  }, [navigate, courseId, loadedCourse.course, pipeline.messages, sidebarSel]);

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
    if (!loadedCourse.course) return undefined;
    return Object.fromEntries(
      loadedCourse.course.nodes.map((n) => [n.conceptKey, { articleStatus: n.articleStatus, childMapStatus: n.childMapStatus }]),
    );
  }, [loadedCourse.course]);

  const mapJsonFromCourse = useMemo(() => {
    if (!loadedCourse.course || loadedCourse.mapNotFound) return null;
    return JSON.stringify({
      nodes: loadedCourse.course.nodes.map((n, i) => ({
        id: i + 1,
        label: n.label,
        description: n.description,
      })),
      edges: loadedCourse.course.edges
        .map((e) => {
          const fromIdx = loadedCourse.course!.nodes.findIndex((n) => n.conceptKey === e.from);
          const toIdx = loadedCourse.course!.nodes.findIndex((n) => n.conceptKey === e.to);
          if (fromIdx === -1 || toIdx === -1) return null;
          return { from: fromIdx + 1, to: toIdx + 1, label: e.label };
        })
        .filter(Boolean),
    });
  }, [loadedCourse.course, loadedCourse.mapNotFound]);

  const mapJson = mapJsonFromCourse ?? pipeline.resultMapJson;
  const validation: MapValidation | null = useMemo(() => {
    if (!pipeline.resultValidationJson) return null;
    try { return JSON.parse(pipeline.resultValidationJson); } catch { return null; }
  }, [pipeline.resultValidationJson]);

  const isViewingExistingMap = !!loadedCourse.course && !loadedCourse.mapNotFound;
  const canSave = !isViewingExistingMap && (validation?.verdict === 'PASS' || validation?.verdict === 'PATCH');
  const showGenerateAll = !!(loadedCourse.course?.compositeMapId && loadedCourse.course?.mapId && !loadedCourse.mapNotFound);

  const selectedDbNode = selectedArticle.selectedDbNode;
  const rootNodeId = useMemo(() => {
    if (!mapJson) return null;
    try {
      const parsed = JSON.parse(mapJson) as { nodes: { id: number }[]; edges: { to: number }[] };
      if (!parsed.nodes?.length) return null;
      const hasIncoming = new Set(parsed.edges?.map((e) => e.to) ?? []);
      const root = parsed.nodes.find((n) => !hasIncoming.has(n.id));
      return root?.id ?? parsed.nodes[0].id;
    } catch { return null; }
  }, [mapJson]);
  const isRootNode = sidebarSel.selectedNode?.id === rootNodeId;
  const hasChildMap = selectedDbNode?.childMapStatus === 'READY';

  // ─── Prop bundles ────────────────────────────────────────────────

  const map = {
    mapJson,
    validation,
    nodeStatuses,
    onNodeClick: sidebarSel.handleNodeClick,
    save: canSave
      ? {
          label: saveMap.isChildMapSave ? 'Save Child Map' : 'Save as Course',
          isSaving: saveMap.isSaving,
          error: saveMap.saveError,
          onSave: () => mapJson && saveMap.handleSaveMap(mapJson),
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
    article: selectedArticle.article,
    isLoadingArticle: selectedArticle.isLoading,
    isGeneratingArticle: selectedArticle.isGenerating,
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
    pdfSidebar: pdf.pdfSidebar,
    closePdfSidebar: pdf.closePdfSidebar,
    mobileTab,
    setMobileTab,
    isCourseLoading: !!courseId && loadedCourse.isLoading,
    courseError: courseId && loadedCourse.error && !loadedCourse.mapNotFound ? loadedCourse.error : null,
  };
}
