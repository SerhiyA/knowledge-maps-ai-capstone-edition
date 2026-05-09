import { describe, it, expect } from 'vitest';
import { loadTransientMap } from '.././loadCurrentMap';

describe('loadTransientMap', () => {
  it('returns parsed GeneratedMap from a session row with resultMapJson', () => {
    const session = { resultMapJson: JSON.stringify({ nodes: [{ id: 1, label: 'X', description: 'x' }], edges: [] }) };
    const result = loadTransientMap(session);
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0].label).toBe('X');
  });

  it('throws when resultMapJson is missing', () => {
    expect(() => loadTransientMap({ resultMapJson: null })).toThrow(/no current map/i);
  });

  it('throws when resultMapJson is invalid JSON', () => {
    expect(() => loadTransientMap({ resultMapJson: '{not-json' })).toThrow();
  });
});
