// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { computeRevisionPlan } from '../computeRevisionPlan';

describe('computeRevisionPlan', () => {
  it('classifies kept, added, and removed concept keys', () => {
    const plan = computeRevisionPlan(
      [
        { id: 'n1', conceptKey: 'a' },
        { id: 'n2', conceptKey: 'b' },
      ],
      [],
      [
        { id: 1, label: 'A', description: '' },        // 'a' kept
        { id: 2, label: 'C', description: '' },        // 'c' new
      ],
      [],
    );
    expect(plan.addedNodeKeys).toEqual(['c']);
    expect(plan.removedNodeKeys).toEqual(['b']);
    expect(plan.removedNodeDbIdByKey.get('b')).toBe('n2');
    expect(plan.addedNodeByKey.get('c')).toEqual({ label: 'C', description: '' });
  });

  it('classifies edge changes by (fromKey, toKey) tuple', () => {
    const plan = computeRevisionPlan(
      [
        { id: 'n1', conceptKey: 'a' },
        { id: 'n2', conceptKey: 'b' },
      ],
      [{ id: 'e1', from: 'a', to: 'b' }],
      [
        { id: 1, label: 'A', description: '' },
        { id: 2, label: 'B', description: '' },
      ],
      [{ from: 2, to: 1, label: 'reversed' }],   // tuple (b,a) — different
    );
    expect(plan.removedEdgeDbIds).toEqual(['e1']);
    expect(plan.addedEdges).toEqual([{ fromKey: 'b', toKey: 'a', label: 'reversed' }]);
  });

  it('keeps edges whose tuple is unchanged (label drift not tracked)', () => {
    const plan = computeRevisionPlan(
      [
        { id: 'n1', conceptKey: 'a' },
        { id: 'n2', conceptKey: 'b' },
      ],
      [{ id: 'e1', from: 'a', to: 'b' }],
      [
        { id: 1, label: 'A', description: '' },
        { id: 2, label: 'B', description: '' },
      ],
      [{ from: 1, to: 2, label: 'new-label' }],   // same tuple
    );
    expect(plan.removedEdgeDbIds).toEqual([]);
    expect(plan.addedEdges).toEqual([]);
  });

  it('skips new edges whose endpoints reference unknown node ids', () => {
    const plan = computeRevisionPlan(
      [],
      [],
      [{ id: 1, label: 'A', description: '' }],
      [{ from: 1, to: 99, label: 'broken' }],   // 99 doesn't exist
    );
    expect(plan.addedEdges).toEqual([]);
  });
});
