import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { LoadCourseState } from '../useLoadCourse';

const reviseMap = vi.fn();
const continuePipeline = vi.fn();
const startFreeFormChat = vi.fn();
const tryArticleRefinement = vi.fn(async () => false);
const refineArticleForNode = vi.fn(async () => true);
const getOrCreateSessionFor = vi.fn(async () => 'rev-session-1');
const resetRevisionSession = vi.fn();
const defaultLoadState: LoadCourseState = { status: 'idle' };
const useLoadCourseMock = vi.fn<() => { state: LoadCourseState; refresh: () => void }>(() => ({ state: defaultLoadState, refresh: vi.fn() }));

// Dynamic sidebar + article mocks so individual tests can simulate "sidebar open with READY article".
const defaultSidebar = { selectedNode: null as null | { label: string; description?: string }, sidebarOpen: false, setSidebarOpen: vi.fn(), handleNodeClick: vi.fn() };
const useNodeSidebarSelectionMock = vi.fn(() => defaultSidebar);
const defaultArticleState = { articleState: { status: 'idle' as 'idle' | 'loading' | 'ready' | 'error' }, selectedDbNode: null };
const useSelectedNodeArticleMock = vi.fn(() => defaultArticleState);

const defaultPipeline = {
  sessionId: 'session-1' as string | null,
  status: 'completed' as 'completed' | 'running' | 'idle' | 'error' | 'waiting_for_input',
  messages: [],
  resultMapJson: JSON.stringify({ nodes: [], edges: [] }) as string | null,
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
  consumeForSave: vi.fn(),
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
    refineArticleForNode,
    resetArticleState: vi.fn(),
  }),
}));
vi.mock('.././useLoadCourse', () => ({ useLoadCourse: () => useLoadCourseMock() }));
vi.mock('.././useCourseCreation', () => ({ useCourseCreation: () => ({ showCreateModal: false, isCreating: false, handleCreateCourse: vi.fn(), createdCourseId: 'c1', uploadedAssetPaths: [] }) }));
vi.mock('.././useNodeSidebarSelection', () => ({ useNodeSidebarSelection: () => useNodeSidebarSelectionMock() }));
vi.mock('.././usePdfSidebar', () => ({ usePdfSidebar: () => ({ pdfSidebarProps: undefined, handleCitationClick: vi.fn() }) }));
vi.mock('.././useSaveMap', () => ({ useSaveMap: () => ({ isSaving: false, saveError: null, hasSaved: false, isChildMapSave: false, handleSaveMap: vi.fn() }) }));
vi.mock('.././useSelectedNodeArticle', () => ({ useSelectedNodeArticle: () => useSelectedNodeArticleMock() }));
vi.mock('.././useChildMapPrepopulation', () => ({ useChildMapPrepopulation: vi.fn() }));
vi.mock('.././useMapRevisionSession', () => ({
  useMapRevisionSession: () => ({ getOrCreateSessionFor, reset: resetRevisionSession }),
}));

vi.mock('../useSessionReattach', () => ({ useSessionReattach: vi.fn(() => ({ hasResolved: true })) }));

const applyHookApply = vi.fn();
vi.mock('../useApplyRevision', () => ({
  useApplyRevision: () => ({ apply: applyHookApply, isApplying: false, error: null }),
}));

import { useAgenticWorkspace } from '.././useAgenticWorkspace';

describe('useAgenticWorkspace.handleSendMessage routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAgenticPipelineMock.mockImplementation(() => defaultPipeline);
    useLoadCourseMock.mockImplementation(() => ({ state: defaultLoadState, refresh: vi.fn() }));
    useNodeSidebarSelectionMock.mockImplementation(() => defaultSidebar);
    useSelectedNodeArticleMock.mockImplementation(() => defaultArticleState);
    tryArticleRefinement.mockImplementation(async () => false);
    refineArticleForNode.mockImplementation(async () => true);
  });

  it('calls reviseMap when status is completed and a result map exists', async () => {
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('shrink labels'));
    expect(reviseMap).toHaveBeenCalledWith({ courseId: 'c1', instruction: 'shrink labels', parentConceptKey: undefined, compositeMapId: undefined });
    expect(continuePipeline).not.toHaveBeenCalled();
    expect(startFreeFormChat).not.toHaveBeenCalled();
  });

  it('routes to article refinement when sidebar is open with a READY article (overrides map context)', async () => {
    useNodeSidebarSelectionMock.mockImplementation(() => ({
      ...defaultSidebar,
      sidebarOpen: true,
      selectedNode: { label: 'Ethics', description: 'd' },
    }));
    useSelectedNodeArticleMock.mockImplementation(() => ({
      articleState: { status: 'ready' as const },
      selectedDbNode: null,
    }));
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('refine this article'));
    expect(refineArticleForNode).toHaveBeenCalledWith({ label: 'Ethics', description: 'd' }, 'refine this article');
    expect(reviseMap).not.toHaveBeenCalled();
  });

  it('exposes composerDisabled when sidebar is open but article is not READY', async () => {
    useNodeSidebarSelectionMock.mockImplementation(() => ({
      ...defaultSidebar,
      sidebarOpen: true,
      selectedNode: { label: 'Ethics' },
    }));
    useSelectedNodeArticleMock.mockImplementation(() => ({
      articleState: { status: 'idle' as const },
      selectedDbNode: null,
    }));
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    expect(result.current.chat.composerDisabled).toBe(true);
  });

  it('composerDisabled is false when sidebar is closed (map context, free to type)', async () => {
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    expect(result.current.chat.composerDisabled).toBe(false);
  });

  it('ignores messages while the pipeline is running', async () => {
    useAgenticPipelineMock.mockImplementation(() => ({ ...defaultPipeline, status: 'running' as const }));
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('quick second message'));
    expect(reviseMap).not.toHaveBeenCalled();
    expect(continuePipeline).not.toHaveBeenCalled();
    expect(startFreeFormChat).not.toHaveBeenCalled();
  });

  it('routes saved-map edits through the revision session', async () => {
    useLoadCourseMock.mockImplementation(() => ({
      state: {
        status: 'loaded' as const,
        course: { courseId: 'c1', compositeMapId: 'cm1', mapId: 'map-99', nodes: [], edges: [] } as any,
      },
      refresh: vi.fn(),
    }));
    useAgenticPipelineMock.mockImplementation(() => ({
      ...defaultPipeline,
      sessionId: null,
      status: 'idle' as const,
      resultMapJson: null,
    }));

    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('rename root'));

    expect(getOrCreateSessionFor).toHaveBeenCalledWith('map-99');
    expect(reviseMap).toHaveBeenCalledWith(expect.objectContaining({
      sessionIdOverride: 'rev-session-1',
      courseId: 'c1',
      instruction: 'rename root',
      mapId: 'map-99',
      compositeMapId: 'cm1',
    }));
    expect(startFreeFormChat).not.toHaveBeenCalled();
  });

  it('exposes revisionDraftActive and prefers pipelineMap when a saved-map draft exists', async () => {
    useLoadCourseMock.mockImplementation(() => ({
      state: {
        status: 'loaded' as const,
        course: { courseId: 'c1', compositeMapId: 'cm1', mapId: 'map-99', nodes: [], edges: [] } as any,
      },
      refresh: vi.fn(),
    }));
    useAgenticPipelineMock.mockImplementation(() => ({
      ...defaultPipeline,
      sessionId: 'rev-session-1',
      status: 'completed' as const,
      resultMapJson: JSON.stringify({ nodes: [{ id: 1, label: 'New Root', description: '' }], edges: [] }),
    }));
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    expect(result.current.revisionDraftActive).toBe(true);
    expect(result.current.map.map?.nodes[0].label).toBe('New Root');
  });

  describe('transient-save (Story A) — save offered regardless of verdict', () => {
    const transientPipeline = (resultValidationJson: string | null) => ({
      ...defaultPipeline,
      sessionId: 'sess-transient',
      status: 'completed' as const,
      resultMapJson: JSON.stringify({ nodes: [{ id: 1, label: 'A', description: '' }], edges: [] }),
      resultValidationJson: resultValidationJson as null, // widen for the mock shape
    });

    it('exposes a save button when verdict is PASS', () => {
      useAgenticPipelineMock.mockImplementation(() => transientPipeline(JSON.stringify({ verdict: 'PASS' })));
      const { result } = renderHook(() => useAgenticWorkspace({ courseId: undefined, conceptKey: undefined, routeState: null, navigate: vi.fn() }));
      expect(result.current.map.save).toBeDefined();
      expect(result.current.map.save?.mode).toBeUndefined(); // transient mode (not apply)
    });

    it('exposes a save button when verdict is REJECT_QUALITY (user decides whether to keep it)', () => {
      useAgenticPipelineMock.mockImplementation(() => transientPipeline(JSON.stringify({ verdict: 'REJECT_QUALITY' })));
      const { result } = renderHook(() => useAgenticWorkspace({ courseId: undefined, conceptKey: undefined, routeState: null, navigate: vi.fn() }));
      expect(result.current.map.save).toBeDefined();
    });

    it('exposes a save button when verdict is REJECT_STRUCTURAL', () => {
      useAgenticPipelineMock.mockImplementation(() => transientPipeline(JSON.stringify({ verdict: 'REJECT_STRUCTURAL' })));
      const { result } = renderHook(() => useAgenticWorkspace({ courseId: undefined, conceptKey: undefined, routeState: null, navigate: vi.fn() }));
      expect(result.current.map.save).toBeDefined();
    });

    it('does NOT expose a save button when there is no result map yet', () => {
      useAgenticPipelineMock.mockImplementation(() => ({ ...defaultPipeline, sessionId: null, status: 'idle' as const, resultMapJson: null }));
      const { result } = renderHook(() => useAgenticWorkspace({ courseId: undefined, conceptKey: undefined, routeState: null, navigate: vi.fn() }));
      expect(result.current.map.save).toBeUndefined();
    });
  });

  it('exposes save with mode=apply when a saved-map draft exists', async () => {
    useLoadCourseMock.mockImplementation(() => ({
      state: {
        status: 'loaded' as const,
        course: { courseId: 'c1', compositeMapId: 'cm1', mapId: 'map-99', nodes: [], edges: [] } as any,
      },
      refresh: vi.fn(),
    }));
    useAgenticPipelineMock.mockImplementation(() => ({
      ...defaultPipeline,
      sessionId: 'rev-session-1',
      status: 'completed' as const,
      resultMapJson: JSON.stringify({ nodes: [{ id: 1, label: 'New', description: '' }], edges: [] }),
    }));
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    expect(result.current.map.save).toBeDefined();
    expect(result.current.map.save?.mode).toBe('apply');
    expect(result.current.map.save?.label).toBe('Apply changes');
    expect(typeof result.current.map.save?.onDiscard).toBe('function');
  });
});
