import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('@/services/course', () => ({
  courseService: {
    applyRevision: vi.fn(),
  },
}));

import { useApplyRevision } from '../useApplyRevision';
import { courseService } from '@/services/course';

const applyRevision = courseService.applyRevision as ReturnType<typeof vi.fn>;

describe('useApplyRevision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    applyRevision.mockResolvedValue({ deletedArticles: 0, addedNodes: 1, removedNodes: 0 });
  });

  it('calls applyRevision with the input and invokes onApplied with the result', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied }));
    await act(async () => {
      await result.current.apply({
        mapId: 'm1',
        compositeMapId: 'cm1',
        nodes: [{ id: 1, label: 'A', description: '' }],
        edges: [],
      });
    });
    expect(applyRevision).toHaveBeenCalledWith({
      mapId: 'm1',
      compositeMapId: 'cm1',
      nodes: [{ id: 1, label: 'A', description: '' }],
      edges: [],
    });
    expect(onApplied).toHaveBeenCalledWith({ deletedArticles: 0, addedNodes: 1, removedNodes: 0 });
    expect(result.current.error).toBeNull();
    expect(result.current.isApplying).toBe(false);
  });

  it('exposes error on service failure and does not call onApplied', async () => {
    applyRevision.mockRejectedValueOnce(new Error('boom'));
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied }));
    await act(async () => {
      await result.current.apply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] });
    });
    expect(result.current.error).toMatch(/boom/);
    expect(onApplied).not.toHaveBeenCalled();
    expect(result.current.isApplying).toBe(false);
  });
});
