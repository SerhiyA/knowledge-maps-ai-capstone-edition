import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useMapSaveProps } from '../useMapSaveProps';

const mapData = {
  nodes: [{ id: 1, label: 'A', description: '' }],
  edges: [{ from: 1, to: 1, label: 'x' }],
};

const baseArgs = {
  mapData,
  revisionDraftActive: false,
  loadedMapId: null,
  loadedCompositeMapId: null,
  applyHook: { requestApply: vi.fn(), isLoading: false, error: null, preview: null },
  pipeline: { reset: vi.fn() },
  revisionSession: { reset: vi.fn() },
  canSaveTransient: false,
  isChildMapSave: false,
  saveMap: { isSaving: false, saveError: null, hasSaved: false, handleSaveMap: vi.fn() },
} as const;

describe('useMapSaveProps', () => {
  it('returns undefined when neither apply-mode nor transient-save conditions hold', () => {
    const { result } = renderHook(() => useMapSaveProps(baseArgs));
    expect(result.current).toBeUndefined();
  });

  it('returns apply-mode props when revisionDraftActive + loadedMapId + loadedCompositeMapId', () => {
    const { result } = renderHook(() =>
      useMapSaveProps({
        ...baseArgs,
        revisionDraftActive: true,
        loadedMapId: 'm1',
        loadedCompositeMapId: 'cm1',
      }),
    );
    expect(result.current).toMatchObject({
      mode: 'apply',
      label: 'Apply changes',
      isSaving: false,
      error: null,
    });
    expect(typeof result.current?.onSave).toBe('function');
    expect(typeof result.current?.onDiscard).toBe('function');
  });

  it('apply-mode onSave calls applyHook.requestApply with the current map', () => {
    const requestApply = vi.fn();
    const { result } = renderHook(() =>
      useMapSaveProps({
        ...baseArgs,
        revisionDraftActive: true,
        loadedMapId: 'm1',
        loadedCompositeMapId: 'cm1',
        applyHook: { requestApply, isLoading: false, error: null, preview: null },
      }),
    );
    result.current?.onSave();
    expect(requestApply).toHaveBeenCalledWith({
      mapId: 'm1',
      compositeMapId: 'cm1',
      nodes: mapData.nodes,
      edges: mapData.edges,
    });
  });

  it('apply-mode onDiscard resets pipeline and revisionSession', () => {
    const pipelineReset = vi.fn();
    const revisionReset = vi.fn();
    const { result } = renderHook(() =>
      useMapSaveProps({
        ...baseArgs,
        revisionDraftActive: true,
        loadedMapId: 'm1',
        loadedCompositeMapId: 'cm1',
        pipeline: { reset: pipelineReset },
        revisionSession: { reset: revisionReset },
      }),
    );
    result.current?.onDiscard?.();
    expect(pipelineReset).toHaveBeenCalled();
    expect(revisionReset).toHaveBeenCalled();
  });

  it('returns transient-save props with "Save root map" when canSaveTransient and not child map', () => {
    const { result } = renderHook(() =>
      useMapSaveProps({ ...baseArgs, canSaveTransient: true }),
    );
    expect(result.current).toMatchObject({ label: 'Save root map', isSaving: false, error: null });
    expect(result.current?.mode).toBeUndefined();
  });

  it('hides the save button once saveMap.hasSaved is true (prevents double-save)', () => {
    const { result } = renderHook(() =>
      useMapSaveProps({
        ...baseArgs,
        canSaveTransient: true,
        saveMap: { isSaving: false, saveError: null, hasSaved: true, handleSaveMap: vi.fn() },
      }),
    );
    expect(result.current).toBeUndefined();
  });

  it('returns transient-save props with "Save Child Map" label when isChildMapSave', () => {
    const { result } = renderHook(() =>
      useMapSaveProps({ ...baseArgs, canSaveTransient: true, isChildMapSave: true }),
    );
    expect(result.current?.label).toBe('Save Child Map');
  });

  it('hides apply-mode UI when saveMap.hasSaved is true (defensive: prevents post-save flicker if revisionDraftActive lingers)', () => {
    const { result } = renderHook(() =>
      useMapSaveProps({
        ...baseArgs,
        revisionDraftActive: true,
        loadedMapId: 'm1',
        loadedCompositeMapId: 'cm1',
        saveMap: { isSaving: false, saveError: null, hasSaved: true, handleSaveMap: vi.fn() },
      }),
    );
    expect(result.current).toBeUndefined();
  });

  it('apply-mode wins over transient when both conditions hold', () => {
    const { result } = renderHook(() =>
      useMapSaveProps({
        ...baseArgs,
        revisionDraftActive: true,
        loadedMapId: 'm1',
        loadedCompositeMapId: 'cm1',
        canSaveTransient: true,
      }),
    );
    expect(result.current?.mode).toBe('apply');
  });

  it('keeps the apply button disabled while the dialog is open (preview present)', () => {
    const { result } = renderHook(() =>
      useMapSaveProps({
        ...baseArgs,
        revisionDraftActive: true,
        loadedMapId: 'm1',
        loadedCompositeMapId: 'cm1',
        applyHook: { requestApply: vi.fn(), isLoading: false, error: null, preview: { addedNodes: 1, removedNodes: 0, addedEdges: 0, removedEdges: 0, articlesToDelete: 0 } },
      }),
    );
    expect(result.current?.isSaving).toBe(true);
  });
});
