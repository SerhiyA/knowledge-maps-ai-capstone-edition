import { useMemo } from 'react';
import type { MapData } from '../components/mapFlowLayout';
import type { MapCanvasSaveProps } from '../components/MapCanvas';
import type { ApplyRevisionInput, RevisionPreview } from '@/services/course/types';

interface UseMapSavePropsArgs {
  mapData: MapData | null;
  // Story B (saved-map revision draft) state
  revisionDraftActive: boolean;
  loadedMapId: string | null;
  loadedCompositeMapId: string | null;
  applyHook: {
    requestApply: (input: ApplyRevisionInput) => void;
    isLoading: boolean;
    error: string | null;
    preview: RevisionPreview | null;
  };
  pipeline: { reset: () => void };
  revisionSession: { reset: () => void };
  // Story A (transient generated-map save) state
  canSaveTransient: boolean;
  isChildMapSave: boolean;
  saveMap: {
    isSaving: boolean;
    saveError: string | null;
    hasSaved: boolean;
    handleSaveMap: (m: MapData) => void;
  };
}

export function useMapSaveProps(args: UseMapSavePropsArgs): MapCanvasSaveProps | undefined {
  const {
    mapData,
    revisionDraftActive,
    loadedMapId,
    loadedCompositeMapId,
    applyHook,
    pipeline,
    revisionSession,
    canSaveTransient,
    isChildMapSave,
    saveMap,
  } = args;

  return useMemo<MapCanvasSaveProps | undefined>(() => {
    // After a successful save, the pipeline state is cleared via `consumeForSave` so
    // `revisionDraftActive` should already be false. The extra `hasSaved` guard is
    // defensive: it prevents a flash of the apply-mode UI if the two state updates
    // are observed in different orders by React.
    if (revisionDraftActive && loadedMapId && loadedCompositeMapId && !saveMap.hasSaved) {
      return {
        mode: 'apply',
        label: 'Apply changes',
        isSaving: applyHook.isLoading || applyHook.preview !== null,
        error: applyHook.error,
        onSave: () => {
          if (!mapData) return;
          applyHook.requestApply({
            mapId: loadedMapId,
            compositeMapId: loadedCompositeMapId,
            nodes: mapData.nodes,
            edges: mapData.edges,
          });
        },
        onDiscard: () => {
          pipeline.reset();
          revisionSession.reset();
        },
      };
    }
    if (canSaveTransient && !saveMap.hasSaved) {
      return {
        label: isChildMapSave ? 'Save Child Map' : 'Save root map',
        isSaving: saveMap.isSaving,
        error: saveMap.saveError,
        onSave: () => mapData && saveMap.handleSaveMap(mapData),
      };
    }
    return undefined;
  }, [
    mapData,
    revisionDraftActive,
    loadedMapId,
    loadedCompositeMapId,
    applyHook.isLoading,
    applyHook.preview,
    applyHook.error,
    applyHook.requestApply,
    pipeline.reset,
    revisionSession.reset,
    canSaveTransient,
    isChildMapSave,
    saveMap.isSaving,
    saveMap.saveError,
    saveMap.hasSaved,
    saveMap.handleSaveMap,
  ]);
}
