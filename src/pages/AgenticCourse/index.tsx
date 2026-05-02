import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import MapCanvas from './components/MapCanvas';
import ChatPanel from './components/ChatPanel';
import NodeSidebar from './components/NodeSidebar';
import PdfSidebar from './components/PdfSidebarEmbedPdf';
import CreateCourseModal from './components/CreateCourseModal';
import { AgenticWorkspaceLayout } from './components/AgenticWorkspaceLayout';
import { useAgenticWorkspace, type ChildMapRouteState } from './hooks/useAgenticWorkspace';

const AgenticCoursePage = () => {
  const navigate = useNavigate();
  const { conceptKey, courseId } = useParams<{ conceptKey?: string; courseId?: string }>();
  const routeState = useLocation().state as ChildMapRouteState | null;

  const ws = useAgenticWorkspace({ courseId, conceptKey, routeState, navigate });

  if (ws.isCourseLoading) return <CenteredSpinner />;
  if (ws.courseError) return <CenteredError message={ws.courseError} />;

  return (
    <div className="h-[calc(100vh-75px)] w-full min-w-0 overflow-hidden">
      <CreateCourseModal {...ws.modal} />
      <NodeSidebar {...ws.sidebar} />

      {ws.pdfSidebar && (
        <div className="hidden lg:block">
          <PdfSidebar
            open={ws.pdfSidebar.open}
            onOpenChange={(open) => { if (!open) ws.closePdfSidebar(); }}
            pdfUrl={ws.pdfSidebar.url}
            fileName={ws.pdfSidebar.fileName}
            searchText={ws.pdfSidebar.searchText}
            initialPage={ws.pdfSidebar.page}
          />
        </div>
      )}

      <AgenticWorkspaceLayout
        map={<MapCanvas {...ws.map} />}
        chat={<ChatPanel {...ws.chat} />}
        mobileTab={ws.mobileTab}
        onMobileTabChange={ws.setMobileTab}
      />
    </div>
  );
};

function CenteredSpinner() {
  return (
    <div className="flex h-[calc(100vh-75px)] w-full items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );
}

function CenteredError({ message }: { message: string }) {
  return (
    <div className="flex h-[calc(100vh-75px)] w-full flex-col items-center justify-center gap-2">
      <p className="text-destructive text-sm">{message}</p>
    </div>
  );
}

export default AgenticCoursePage;
