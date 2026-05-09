import { describe, it, expect } from 'vitest';
import { validateGraphIntegrity } from '../validateGraphIntegrity';

describe('validateGraphIntegrity', () => {
  it('passes for a clean tree', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'Root' },
        { id: 2, label: 'Child A' },
        { id: 3, label: 'Child B' },
      ],
      [
        { from: 1, to: 2 },
        { from: 1, to: 3 },
      ],
    );
    expect(result.valid).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it('fails when an edge endpoint references a non-existent node', () => {
    const result = validateGraphIntegrity(
      [{ id: 1, label: 'Root' }],
      [{ from: 1, to: 99 }],
    );
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /99/.test(r))).toBe(true);
  });

  it('fails when two labels produce the same concept key', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'Root' },
        { id: 2, label: 'Foo Bar' },  // collapses to "foo_bar"
        { id: 3, label: 'Foo-Bar' },  // hyphens → spaces → also "foo_bar"
      ],
      [
        { from: 1, to: 2 },
        { from: 1, to: 3 },
      ],
    );
    // Verified: nodeLabelToConceptKey replaces hyphens with spaces before removing
    // non-word chars, so 'Foo Bar' and 'Foo-Bar' both become 'foo_bar'.
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /duplicate.*concept.*key/i.test(r))).toBe(true);
  });

  it('fails on a cycle', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'A' },
        { id: 2, label: 'B' },
      ],
      [
        { from: 1, to: 2 },
        { from: 2, to: 1 },
      ],
    );
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /cycle/i.test(r))).toBe(true);
  });

  it('fails when nodes are unreachable from the root', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'Root' },
        { id: 2, label: 'Reachable' },
        { id: 3, label: 'Orphan' },
      ],
      [{ from: 1, to: 2 }],
    );
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /unreach|disconnect|root/i.test(r))).toBe(true);
  });

  it('accumulates multiple violations', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'A' },
        { id: 2, label: 'A' },           // duplicate label → duplicate concept key
      ],
      [
        { from: 1, to: 2 },
        { from: 2, to: 99 },             // bad endpoint
      ],
    );
    expect(result.reasons.length).toBeGreaterThanOrEqual(2);
  });
});
