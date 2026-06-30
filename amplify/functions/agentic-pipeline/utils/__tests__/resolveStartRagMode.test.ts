import { describe, it, expect, vi } from 'vitest';

// Mock the whole vectorStore service barrel — it pulls in OpenAI/Neo4j clients that
// are not available in the unit-test environment. Only isRagMode is needed here.
vi.mock('../../../_services/vectorStore', () => ({
  isRagMode: (x: unknown): boolean => x === 'VECTOR' || x === 'GRAPH',
}));

import { resolveStartRagMode } from '../resolveStartRagMode';

describe('resolveStartRagMode', () => {
  it('arg GRAPH wins over course VECTOR (root-create override)', () => {
    expect(resolveStartRagMode('GRAPH', 'VECTOR')).toBe('GRAPH');
  });

  it('arg absent + course GRAPH → GRAPH (child-map fix)', () => {
    expect(resolveStartRagMode(undefined, 'GRAPH')).toBe('GRAPH');
  });

  it('both absent → VECTOR (safe default)', () => {
    expect(resolveStartRagMode(undefined, undefined)).toBe('VECTOR');
  });

  it('invalid arg + invalid course → VECTOR', () => {
    expect(resolveStartRagMode('INVALID', 'UNKNOWN')).toBe('VECTOR');
  });

  it('arg VECTOR wins over course GRAPH', () => {
    expect(resolveStartRagMode('VECTOR', 'GRAPH')).toBe('VECTOR');
  });
});
