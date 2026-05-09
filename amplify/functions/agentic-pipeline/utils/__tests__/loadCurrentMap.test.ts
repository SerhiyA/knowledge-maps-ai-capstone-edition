import { describe, it, expect, vi } from 'vitest';
import { loadTransientMap } from '.././loadCurrentMap';
import { loadSavedMap } from '../loadCurrentMap';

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

describe('loadSavedMap', () => {
  function fakeClient(nodes: any[], edges: any[]) {
    return {
      models: {
        Node: {
          listNodeByMapId: vi.fn(async () => ({ data: nodes, nextToken: null })),
        },
        Map: {
          get: vi.fn(async () => ({ data: { id: 'm1', edges } })),
        },
      },
    } as any;
  }

  it('folds rows into a GeneratedMap with synthetic numeric ids', async () => {
    const dbNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: 'a', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'n2', conceptKey: 'b', label: 'B', description: 'b', createdAt: '2026-01-02T00:00:00.000Z' },
    ];
    const dbEdges = [{ id: 'e1', from: 'a', to: 'b', label: 'has' }];
    const client = fakeClient(dbNodes, dbEdges);
    const map = await loadSavedMap(client, 'm1');
    expect(map.nodes).toEqual([
      { id: 1, label: 'A', description: 'a' },
      { id: 2, label: 'B', description: 'b' },
    ]);
    expect(map.edges).toEqual([{ from: 1, to: 2, label: 'has' }]);
    expect(client.models.Map.get).toHaveBeenCalledWith({ id: 'm1' }, expect.anything());
  });

  it('orders nodes deterministically by createdAt then id', async () => {
    // Reverse insertion order; expect output in createdAt order.
    const dbNodes = [
      { id: 'n2', conceptKey: 'b', label: 'B', description: 'b', createdAt: '2026-01-02T00:00:00.000Z' },
      { id: 'n1', conceptKey: 'a', label: 'A', description: 'a', createdAt: '2026-01-01T00:00:00.000Z' },
    ];
    const client = fakeClient(dbNodes, []);
    const map = await loadSavedMap(client, 'm1');
    expect(map.nodes[0].label).toBe('A');
    expect(map.nodes[1].label).toBe('B');
  });

  it('throws when the map has no nodes', async () => {
    const client = fakeClient([], []);
    await expect(loadSavedMap(client, 'm1')).rejects.toThrow(/no nodes/i);
  });

  it('skips edges that reference unknown nodes', async () => {
    const dbNodes = [{ id: 'n1', conceptKey: 'a', label: 'A', description: 'a', createdAt: '2026-01-01T00:00:00.000Z' }];
    const dbEdges = [{ id: 'e1', from: 'a', to: 'phantom', label: 'has' }];
    const client = fakeClient(dbNodes, dbEdges);
    const map = await loadSavedMap(client, 'm1');
    expect(map.edges).toHaveLength(0);
  });
});
