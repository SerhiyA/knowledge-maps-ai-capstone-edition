import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const reviseMap = vi.fn();
const continuePipeline = vi.fn();
const startFreeFormChat = vi.fn();
const tryArticleRefinement = vi.fn(async () => false);

const defaultPipeline = {
  sessionId: 'session-1',
  status: 'completed' as 'completed' | 'running' | 'idle' | 'error' | 'waiting_for_input',
  messages: [],
  resultMapJson: JSON.stringify({ nodes: [], edges: [] }),
  resultValidationJson: null,
  vectorStoreId: null,
  error: null,
  attachedFiles: [],
  attachFile: vi.fn(),
  removeFile: vi.fn(),
  startNewCourse: vi.fn(),
  startChildMap: vi.fn(),
  startFreeFormChat,
  continuePipeline,
  addLocalMessage: vi.fn(),
  attachToSession: vi.fn(),
  reset: vi.fn(),
  reviseMap,
};
const useAgenticPipelineMock = vi.fn(() => defaultPipeline);
vi.mock('.././useAgenticPipeline', () => ({
  useAgenticPipeline: () => useAgenticPipelineMock(),
}));

vi.mock('.././useArticleActions', () => ({
  useArticleActions: () => ({
    isBatchRunning: false,
    handleGenerateArticle: vi.fn(),
    handleGenerateAll: vi.fn(),
    tryArticleRefinement,
    resetArticleState: vi.fn(),
  }),
}));
vi.mock('.././useLoadCourse', () => ({ useLoadCourse: () => ({ state: { status: 'idle' }, refresh: vi.fn() }) }));
vi.mock('.././useCourseCreation', () => ({ useCourseCreation: () => ({ showCreateModal: false, isCreating: false, handleCreateCourse: vi.fn(), createdCourseId: 'c1', uploadedAssetPaths: [] }) }));
vi.mock('.././useNodeSidebarSelection', () => ({ useNodeSidebarSelection: () => ({ selectedNode: null, sidebarOpen: false, setSidebarOpen: vi.fn(), handleNodeClick: vi.fn() }) }));
vi.mock('.././usePdfSidebar', () => ({ usePdfSidebar: () => ({ pdfSidebarProps: undefined, handleCitationClick: vi.fn() }) }));
vi.mock('.././useSaveMap', () => ({ useSaveMap: () => ({ isSaving: false, saveError: null, isChildMapSave: false, handleSaveMap: vi.fn() }) }));
vi.mock('.././useSelectedNodeArticle', () => ({ useSelectedNodeArticle: () => ({ articleState: { status: 'idle' }, selectedDbNode: null }) }));
vi.mock('.././useChildMapPrepopulation', () => ({ useChildMapPrepopulation: vi.fn() }));

import { useAgenticWorkspace } from '.././useAgenticWorkspace';

describe('useAgenticWorkspace.handleSendMessage routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAgenticPipelineMock.mockImplementation(() => defaultPipeline);
    tryArticleRefinement.mockImplementation(async () => false);
  });

  it('calls reviseMap when status is completed and a result map exists', async () => {
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('shrink labels'));
    expect(reviseMap).toHaveBeenCalledWith({ courseId: 'c1', instruction: 'shrink labels', parentConceptKey: undefined, compositeMapId: undefined });
    expect(continuePipeline).not.toHaveBeenCalled();
    expect(startFreeFormChat).not.toHaveBeenCalled();
  });

  it('lets article refinement intercept first', async () => {
    tryArticleRefinement.mockResolvedValueOnce(true);
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('refine the article'));
    expect(reviseMap).not.toHaveBeenCalled();
  });

  it('ignores messages while the pipeline is running', async () => {
    useAgenticPipelineMock.mockImplementation(() => ({ ...defaultPipeline, status: 'running' as const }));
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('quick second message'));
    expect(reviseMap).not.toHaveBeenCalled();
    expect(continuePipeline).not.toHaveBeenCalled();
    expect(startFreeFormChat).not.toHaveBeenCalled();
  });
});
