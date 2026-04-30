import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Map, MessageSquare, Loader2 } from 'lucide-react';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from '@/components/ui/resizable';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import MapCanvas from './components/MapCanvas';
import ChatPanel from './components/ChatPanel';
import NodeSidebar from './components/NodeSidebar';
// import PdfSidebar from './components/PdfSidebar';
import PdfSidebar from './components/PdfSidebarEmbedPdf';
import CreateCourseModal, { type CourseBriefData } from './components/CreateCourseModal';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../amplify/data/resource';
import { useAgenticPipeline } from './hooks/useAgenticPipeline';
import { useLoadCourse } from './hooks/useLoadCourse';
import { getCurrentUserId } from '@/utils/getCurrentUser.utils';
import { uploadData, getUrl } from 'aws-amplify/storage';
import { CourseService } from '@/services/course/Course.service';

const client = generateClient<Schema>();

interface SelectedNode {
  id: number;
  label: string;
  description: string;
}

interface ChildMapRouteState {
  parentNode?: { label: string; description: string };
  parentTopic?: string;
}

interface PendingArticleRefinement {
  nodeId: string;
  nodeConceptKey: string;
  nodeLabel: string;
}

const AgenticCoursePage = () => {
  const navigate = useNavigate();
  const { conceptKey, courseId } = useParams<{ conceptKey?: string; courseId?: string }>();
  const location = useLocation();
  const routeState = location.state as ChildMapRouteState | null;

  const pipeline = useAgenticPipeline();
  const loadedCourse = useLoadCourse(courseId, conceptKey);
  const [mobileTab, setMobileTab] = useState('chat');
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingArticleRefinement, setPendingArticleRefinement] = useState<PendingArticleRefinement | null>(null);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [pdfSidebar, setPdfSidebar] = useState<{
    open: boolean;
    url: string;
    fileName: string;
    searchText: string | null;
    page?: number;
  } | null>(null);

  // Auto-switch to map tab on mobile when generation completes
  useEffect(() => {
    if (pipeline.isCompleted && pipeline.resultMapJson) {
      setMobileTab('map');
    }
  }, [pipeline.isCompleted, pipeline.resultMapJson]);

  // Show create modal for new courses (not child maps, not existing courses)
  useEffect(() => {
    if (!courseId && !conceptKey && !pipeline.sessionId) {
      setShowCreateModal(true);
    }
  }, [courseId, conceptKey, pipeline.sessionId]);

  // Track the courseId created by the modal (stays on /agentic-course during generation)
  const [createdCourseId, setCreatedCourseId] = useState<string | null>(null);

  // Handle course creation from modal
  const handleCreateCourse = useCallback(async (data: CourseBriefData) => {
    setIsCreating(true);
    try {
      const userId = await getCurrentUserId();
      const { data: courseData } = await client.models.Course.create({
        name: data.name,
        description: data.description || '',
        focusAreas: data.focusAreas || '',
        audienceInfo: data.audienceInfo || '',
        authors: [userId],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);
      if (!courseData) throw new Error('Failed to create course');
      const newCourseId = (courseData as any).id;

      // Upload files to S3 and collect paths
      const uploadedPaths: string[] = [];

      if (data.files.length > 0) {
        for (const file of data.files) {
          const result = await uploadData({
            path: `course-assets/${newCourseId}/${file.name}`,
            data: file,
          }).result;

          uploadedPaths.push(result.path);
        }
      }

      setCreatedCourseId(newCourseId);
      setShowCreateModal(false);

      // Start pipeline directly — stay on /agentic-course
      pipeline.addLocalMessage('system', `Creating concept map for "${data.name}"...`, 'System');
      pipeline.startPipeline({
        topic: data.name,
        courseDescription: data.description,
        focusAreas: data.focusAreas,
        audienceInfo: data.audienceInfo,
        courseId: newCourseId,
        preUploadedAssetPaths: uploadedPaths.length > 0 ? uploadedPaths : undefined,
      });
    } catch (err: any) {
      console.error('[AgenticCoursePage] Failed to create course:', err);
    } finally {
      setIsCreating(false);
    }
  }, [pipeline]);

  // Pre-populate chat for child map generation (run once on mount)
  const hasPrePopulated = useRef(false);
  useEffect(() => {
    if (hasPrePopulated.current) return;
    if (conceptKey && routeState?.parentNode && !pipeline.sessionId) {
      hasPrePopulated.current = true;
      const parentLabel = routeState.parentNode.label;
      const parentTopic = routeState.parentTopic || '';
      const prefilledMessage = `Generate a detailed child map for "${parentLabel}"${parentTopic ? ` (from the course "${parentTopic}")` : ''}. This should explore the sub-concepts of "${parentLabel}" in depth.`;

      pipeline.addLocalMessage(
        'system',
        `You are generating a child map for the concept "${parentLabel}". The parent node description: "${routeState.parentNode.description}"`,
        'System'
      );
      pipeline.addLocalMessage('user', prefilledMessage);
    }
  }, [conceptKey, routeState, pipeline.sessionId, pipeline.addLocalMessage]);

  // Pre-populate chat for child map generation in course mode (no route state)
  const hasPrePopulatedCourse = useRef(false);
  useEffect(() => {
    if (hasPrePopulatedCourse.current) return;
    if (!courseId || !conceptKey || !loadedCourse.mapNotFound || !loadedCourse.course) return;
    hasPrePopulatedCourse.current = true;

    const conceptLabel = conceptKey.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const courseName = loadedCourse.course.courseName;
    const parentNodes = loadedCourse.course.parentNodeLabels || [];

    pipeline.addLocalMessage(
      'system',
      `You are generating a child map for the concept "${conceptLabel}" in the course "${courseName}".`,
      'System'
    );

    // Build rich course description so Intent Refiner has full parent context
    const courseDescription = [
      `This is a CHILD MAP within the course "${courseName}".`,
      `The parent concept map covers: ${parentNodes.join(', ')}.`,
      `Focus specifically on "${conceptLabel}" in the context of the parent course.`,
      `Do not re-ask about target audience, scope, or depth — infer from the parent course context.`,
    ].join(' ');

    // Auto-start the pipeline with full context
    const userMessage = `Generate a detailed child map for "${conceptLabel}". This should explore the sub-concepts in depth.`;
    pipeline.startPipeline({
      topic: userMessage,
      courseDescription,
      courseId,
      parentConceptKey: conceptKey,
      compositeMapId: loadedCourse.course.compositeMapId,
    });
  }, [courseId, conceptKey, loadedCourse.mapNotFound, loadedCourse.course, pipeline.addLocalMessage]);

  const handleSendMessage = async (message: string) => {
    // If there's a pending article refinement, route to the article Lambda
    if (pendingArticleRefinement && loadedCourse.course) {
      pipeline.addLocalMessage('user', message);
      try {
        const sessionId = await getOrCreateSessionId();
        await (client.mutations as any).generateAgenticArticle({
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
      return;
    }

    // Otherwise: map pipeline routing
    if (pipeline.sessionId) {
      pipeline.continuePipeline(message);
    } else {
      setPendingArticleRefinement(null);
      const effectiveCourseId = courseId || createdCourseId;
      if (!effectiveCourseId) return;
      pipeline.startPipeline({
        topic: message,
        courseId: effectiveCourseId,
        parentConceptKey: conceptKey || undefined,
        compositeMapId: loadedCourse.course?.compositeMapId || undefined,
      });
    }
  };

  const handleReset = () => {
    pipeline.reset();
    setMobileTab('chat');
    setPendingArticleRefinement(null);
  };

  const handleNodeClick = useCallback((node: SelectedNode) => {
    setSelectedNode(node);
    setSidebarOpen(true);
  }, []);

  // Create or reuse a session for article generation in course mode
  const courseSessionRef = useRef<string | null>(null);
  const getOrCreateSessionId = useCallback(async (): Promise<string> => {
    // If pipeline has an active session, use it
    if (pipeline.sessionId) return pipeline.sessionId;
    // If we already created a course-mode session, reuse it
    if (courseSessionRef.current) return courseSessionRef.current;
    // Create a lightweight session for chat messages
    const { data } = await client.models.AgenticSession.create({
      threadId: `article_${Date.now()}`,
      status: 'RUNNING',
      userId: 'local',
      courseId: loadedCourse.course?.courseId || undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any);
    const newSessionId = (data as any)?.id;
    if (newSessionId) {
      courseSessionRef.current = newSessionId;
      pipeline.subscribeToMessages(newSessionId);
    }
    return newSessionId || '';
  }, [pipeline.sessionId, loadedCourse.course?.courseId]);

  const handleGenerateArticle = useCallback(async (node: SelectedNode) => {
    // Keep sidebar open — user can watch progress and read the article as it's generated
    pipeline.addLocalMessage('user', `Generate Article for "${node.label}"`);

    const courseData = loadedCourse.course;
    if (!courseData) {
      pipeline.addLocalMessage(
        'assistant',
        'Please save the course first before generating articles.',
        'ArticleGenerator',
      );
      return;
    }

    const dbNode = courseData.nodes.find((n) => n.label === node.label);
    if (!dbNode) {
      pipeline.addLocalMessage('system', `Node "${node.label}" not found in course data.`, 'ArticleGenerator');
      return;
    }

    try {
      const sessionId = await getOrCreateSessionId();
      await (client.mutations as any).generateAgenticArticle({
        courseId: courseData.courseId,
        compositeMapId: courseData.compositeMapId,
        nodeId: dbNode.id,
        nodeConceptKey: dbNode.conceptKey,
        sessionId,
      });
      // Track this article as the current refinement target
      setPendingArticleRefinement({
        nodeId: dbNode.id,
        nodeConceptKey: dbNode.conceptKey,
        nodeLabel: node.label,
      });
    } catch (err: any) {
      pipeline.addLocalMessage('system', `Failed to start article generation: ${err.message || 'Unknown error'}`, 'ArticleGenerator');
    }
  }, [loadedCourse.course, pipeline.addLocalMessage, getOrCreateSessionId]);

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
      await (client.mutations as any).generateAllArticles({
        courseId: courseData.courseId,
        compositeMapId: courseData.compositeMapId,
        mapId: courseData.mapId,
        sessionId,
        mode,
      });
      // Safety fallback: clear batch state after 2 minutes in case completion message is missed
      setTimeout(() => setIsBatchRunning(false), 120000);
    } catch (err: any) {
      pipeline.addLocalMessage('system', `Failed to start batch generation: ${err.message || 'Unknown error'}`, 'BatchArticleGenerator');
      setIsBatchRunning(false);
    }
  }, [loadedCourse.course, pipeline.addLocalMessage, getOrCreateSessionId]);

  // Watch for batch completion message to clear isBatchRunning
  useEffect(() => {
    if (!isBatchRunning) return;
    const lastMessage = pipeline.messages[pipeline.messages.length - 1];
    if (lastMessage && lastMessage.agentName === 'BatchArticleGenerator' &&
        lastMessage.content.startsWith('Batch complete:')) {
      setIsBatchRunning(false);
    }
  }, [pipeline.messages, isBatchRunning]);

  const handleGenerateChildMap = useCallback((node: SelectedNode) => {
    setSidebarOpen(false);
    if (courseId && loadedCourse.course) {
      // In course mode — navigate to course child map route
      navigate(`/agentic-course/course/${courseId}/${encodeURIComponent(nodeLabelToConceptKey(node.label))}`);
    } else {
      // In generate mode — navigate with route state
      const firstUserMessage = pipeline.messages.find((m) => m.role === 'user');
      navigate(`/agentic-course/${encodeURIComponent(nodeLabelToConceptKey(node.label))}`, {
        state: {
          parentNode: { label: node.label, description: node.description },
          parentTopic: firstUserMessage?.content,
        } satisfies ChildMapRouteState,
      });
    }
  }, [navigate, courseId, loadedCourse.course, pipeline.messages]);

  const handleExploreChildMap = useCallback((node: SelectedNode) => {
    setSidebarOpen(false);
    if (courseId) {
      navigate(`/agentic-course/course/${courseId}/${encodeURIComponent(nodeLabelToConceptKey(node.label))}`);
    } else {
      navigate(`/agentic-course/${encodeURIComponent(nodeLabelToConceptKey(node.label))}`);
    }
  }, [navigate, courseId]);

  const courseService = useRef(new CourseService()).current;

  const pdfSidebarFileRef = useRef<string | null>(null);
  const assetUrlCache = useRef<Record<string, { s3Path: string; presignedUrl: string }>>({});
  useEffect(() => {
    pdfSidebarFileRef.current = pdfSidebar?.fileName ?? null;
  }, [pdfSidebar]);

  const handleCitationClick = useCallback(async (citation: { fileName: string; quote: string; pageNumber?: number }) => {
    const effectiveCourseId = courseId || createdCourseId;
    if (!effectiveCourseId) return;

    const decodedFileName = decodeURIComponent(citation.fileName);

    const searchText = citation.quote
      ? citation.quote.replace(/…$/, '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
      : null;

    if (pdfSidebarFileRef.current === decodedFileName) {
      setPdfSidebar(prev => prev ? { ...prev, searchText, page: citation.pageNumber } : prev);
      return;
    }

    try {
      let cached = assetUrlCache.current[decodedFileName];

      if (!cached) {
        const asset = await courseService.getCourseAssetByName(effectiveCourseId, decodedFileName);
        if (!asset) return;

        const urlResult = await getUrl({ path: asset.url });
        cached = { s3Path: asset.url, presignedUrl: urlResult.url.toString() };
        assetUrlCache.current[decodedFileName] = cached;
      }

      setPdfSidebar({
        open: true,
        url: cached.presignedUrl,
        fileName: decodedFileName,
        searchText,
        page: citation.pageNumber,
      });
    } catch (err) {
      console.error('[AgenticCoursePage] Failed to load PDF for citation:', err);
    }
  }, [courseId, createdCourseId, courseService]);

  const chatProps = {
    messages: pipeline.messages,
    isLoading: pipeline.isLoading,
    isWaitingForInput: pipeline.isWaitingForInput,
    isCompleted: pipeline.isCompleted,
    hasSession: !!pipeline.sessionId,
    onSendMessage: handleSendMessage,
    onReset: handleReset,
    attachedFiles: pipeline.attachedFiles,
    onAttachFile: pipeline.attachFile,
    onRemoveFile: pipeline.removeFile,
    hideAttachment: !conceptKey,
  };

  const isChildMapGenMode = !!courseId && !!conceptKey && loadedCourse.mapNotFound;

  const nodeStatuses = loadedCourse.course
    ? Object.fromEntries(
        loadedCourse.course.nodes.map((n) => [
          n.conceptKey,
          { articleStatus: n.articleStatus, childMapStatus: n.childMapStatus },
        ]),
      )
    : undefined;

  const firstUserMessage = pipeline.messages.find((m) => m.role === 'user');
  const mapProps = (loadedCourse.course && !loadedCourse.mapNotFound)
    ? {
        mapJson: JSON.stringify({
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
        }),
        validationJson: null,
        topic: loadedCourse.course.courseName,
        onNodeClick: handleNodeClick,
        sessionId: pipeline.sessionId,
        vectorStoreId: loadedCourse.course.vectorStoreId,
        assetPaths: pipeline.assetPaths,
        compositeMapId: loadedCourse.course.compositeMapId as string | null,
        parentConceptKey: null as string | null,
        mapId: loadedCourse.course.mapId as string | null,
        onGenerateAll: handleGenerateAll,
        isBatchRunning,
        nodeStatuses,
        courseId: courseId || null,
      }
    : {
        mapJson: pipeline.resultMapJson,
        validationJson: pipeline.resultValidationJson,
        topic: firstUserMessage?.content,
        onNodeClick: handleNodeClick,
        sessionId: pipeline.sessionId,
        vectorStoreId: pipeline.vectorStoreId,
        assetPaths: pipeline.assetPaths,
        compositeMapId: isChildMapGenMode ? loadedCourse.course?.compositeMapId || null : null,
        parentConceptKey: isChildMapGenMode ? conceptKey || null : null,
        mapId: null as string | null,
        onGenerateAll: undefined,
        isBatchRunning: false,
        nodeStatuses: undefined,
        courseId: courseId || createdCourseId || null,
      };

  // Determine if selected node is root (id === 1)
  const isRootNode = selectedNode?.id === 1;

  const selectedDbNode = loadedCourse.course?.nodes.find(
    (n) => n.label === selectedNode?.label
  );
  const hasChildMap = selectedDbNode?.childMapStatus === 'READY';

  if (courseId && loadedCourse.isLoading) {
    return (
      <div className="flex h-[calc(100vh-75px)] w-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (courseId && loadedCourse.error && !loadedCourse.mapNotFound) {
    return (
      <div className="flex h-[calc(100vh-75px)] w-full flex-col items-center justify-center gap-2">
        <p className="text-destructive text-sm">{loadedCourse.error}</p>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-75px)] w-full min-w-0 overflow-hidden">
      {/* Course creation modal */}
      <CreateCourseModal
        open={showCreateModal}
        onCancel={() => navigate(-1)}
        onSubmit={handleCreateCourse}
        isSubmitting={isCreating}
      />

      {/* Node detail sidebar */}
      <NodeSidebar
        node={selectedNode}
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        hasChildMap={hasChildMap}
        onGenerateArticle={handleGenerateArticle}
        onGenerateChildMap={handleGenerateChildMap}
        onExploreChildMap={handleExploreChildMap}
        isRootNode={isRootNode}
        compositeMapId={loadedCourse.course?.compositeMapId || null}
        nodeConceptKey={selectedDbNode?.conceptKey || null}
        articleStatus={selectedDbNode?.articleStatus}
        onCitationClick={handleCitationClick}
      />

      {/* PDF preview sidebar (desktop only) */}
      {pdfSidebar && (
        <div className="hidden lg:block">
          <PdfSidebar
            open={pdfSidebar.open}
            onOpenChange={(open) => {
              if (!open) setPdfSidebar(null);
            }}
            pdfUrl={pdfSidebar.url}
            fileName={pdfSidebar.fileName}
            searchText={pdfSidebar.searchText}
            initialPage={pdfSidebar.page}
          />
        </div>
      )}

      {/* Mobile layout */}
      <Tabs value={mobileTab} onValueChange={setMobileTab} className="flex h-full w-full min-w-0 flex-col lg:hidden">
        <TabsList>
          <TabsTrigger value="map">
            <Map className="h-4 w-4" />
            Map
          </TabsTrigger>
          <TabsTrigger value="chat">
            <MessageSquare className="h-4 w-4" />
            Chat
          </TabsTrigger>
        </TabsList>
        <TabsContent value="map" className="min-w-0">
          <MapCanvas {...mapProps} />
        </TabsContent>
        <TabsContent value="chat" className="min-w-0">
          <ChatPanel {...chatProps} />
        </TabsContent>
      </Tabs>

      {/* Desktop layout */}
      <div className="hidden h-full w-full min-w-0 lg:block">
        <ResizablePanelGroup orientation="horizontal" className="min-w-0">
          <ResizablePanel defaultSize="75%" minSize="40%" className="min-w-0">
            <MapCanvas {...mapProps} />
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel defaultSize="25%" minSize="20%" maxSize="50%" className="min-w-0">
            <ChatPanel {...chatProps} />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
};

export default AgenticCoursePage;
