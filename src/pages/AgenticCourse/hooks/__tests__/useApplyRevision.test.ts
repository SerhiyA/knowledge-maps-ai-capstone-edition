import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const { previewRevision, applyRevision } = vi.hoisted(() => ({
  previewRevision: vi.fn(),
  applyRevision: vi.fn(),
}));

const { markSessionConsumed } = vi.hoisted(() => ({
  markSessionConsumed: vi.fn(async () => {}),
}));

vi.mock('@/services/course', () => ({ courseService: { previewRevision, applyRevision } }));
vi.mock('@/services/agenticPipeline', () => ({ agenticPipelineService: { markSessionConsumed } }));

import { useApplyRevision } from '../useApplyRevision';

describe('useApplyRevision (two-stage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    previewRevision.mockResolvedValue({
      addedNodes: 1, removedNodes: 0, addedEdges: 0, removedEdges: 0, articlesToDelete: 0,
    });
    applyRevision.mockResolvedValue({ addedNodes: 1, removedNodes: 0, deletedArticles: 0 });
    markSessionConsumed.mockResolvedValue(undefined);
  });

  it('requestApply loads preview and exposes it (does not apply yet)', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied, sessionId: null }));
    await act(async () => {
      await result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] });
    });
    expect(previewRevision).toHaveBeenCalledTimes(1);
    expect(applyRevision).not.toHaveBeenCalled();
    expect(result.current.preview).toEqual(expect.objectContaining({ addedNodes: 1 }));
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('confirmApply executes and calls onApplied', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied, sessionId: null }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    await act(async () => result.current.confirmApply());
    expect(applyRevision).toHaveBeenCalledTimes(1);
    expect(onApplied).toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
  });

  it('cancelApply clears the pending preview without applying', async () => {
    const { result } = renderHook(() => useApplyRevision({ onApplied: vi.fn(), sessionId: null }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    act(() => result.current.cancelApply());
    expect(result.current.preview).toBeNull();
    expect(applyRevision).not.toHaveBeenCalled();
  });

  it('short-circuits: no-impact preview applies immediately without showing the dialog', async () => {
    previewRevision.mockResolvedValueOnce({
      addedNodes: 0, removedNodes: 0, addedEdges: 0, removedEdges: 0, articlesToDelete: 0,
    });
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied, sessionId: null }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    expect(applyRevision).toHaveBeenCalledTimes(1);
    expect(onApplied).toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
  });

  it('exposes error if preview fails', async () => {
    previewRevision.mockRejectedValueOnce(new Error('preview boom'));
    const { result } = renderHook(() => useApplyRevision({ onApplied: vi.fn(), sessionId: null }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    expect(result.current.error).toMatch(/preview boom/);
    expect(applyRevision).not.toHaveBeenCalled();
  });

  it('exposes error if apply fails after preview succeeded', async () => {
    applyRevision.mockRejectedValueOnce(new Error('apply boom'));
    const { result } = renderHook(() => useApplyRevision({ onApplied: vi.fn(), sessionId: null }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    await act(async () => result.current.confirmApply());
    expect(result.current.error).toMatch(/apply boom/);
  });

  it('marks the session consumed after a successful confirmApply', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied, sessionId: 's1' }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    await act(async () => result.current.confirmApply());
    expect(markSessionConsumed).toHaveBeenCalledWith('s1');
  });

  it('marks the session consumed on short-circuit (no-impact) apply', async () => {
    previewRevision.mockResolvedValueOnce({
      addedNodes: 0, removedNodes: 0, addedEdges: 0, removedEdges: 0, articlesToDelete: 0,
    });
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied, sessionId: 's1' }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    expect(markSessionConsumed).toHaveBeenCalledWith('s1');
  });

  it('does not call markSessionConsumed when sessionId is null', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied, sessionId: null }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    await act(async () => result.current.confirmApply());
    expect(markSessionConsumed).not.toHaveBeenCalled();
  });
});
