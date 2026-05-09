// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { CourseService } from '../Course.service';
import type { MapNode, MapEdge } from '@/pages/AgenticCourse/components/mapFlowLayout';

interface FakeCalls {
  nodeCreate: any[];
  nodeDelete: string[];
  edgeCreate: any[];
  edgeDelete: string[];
  articleDelete: string[];
}

function fakeClient(opts: { existingNodes?: any[]; existingEdges?: any[]; existingArticles?: any[] } = {}) {
  const calls: FakeCalls = {
    nodeCreate: [],
    nodeDelete: [],
    edgeCreate: [],
    edgeDelete: [],
    articleDelete: [],
  };
  let nodeCreateCounter = 0;
  return {
    calls,
    client: {
      models: {
        Node: {
          listNodeByMapId: vi.fn(async () => ({ data: opts.existingNodes ?? [], nextToken: null })),
          create: vi.fn(async (n: any) => {
            calls.nodeCreate.push(n);
            return { data: { ...n, id: `new-node-${++nodeCreateCounter}` } };
          }),
          delete: vi.fn(async ({ id }: any) => {
            calls.nodeDelete.push(id);
            return {};
          }),
        },
        Map: {
          get: vi.fn(async () => ({ data: { id: 'm1', edges: opts.existingEdges ?? [] } })),
        },
        Edge: {
          create: vi.fn(async (e: any) => {
            calls.edgeCreate.push(e);
            return { data: { ...e, id: 'new-edge' } };
          }),
          delete: vi.fn(async ({ id }: any) => {
            calls.edgeDelete.push(id);
            return {};
          }),
        },
        Article: {
          listArticleByCompositeMapIdAndConceptKey: vi.fn(async ({ conceptKey }: any) => ({
            data: (opts.existingArticles ?? []).filter((a) => a.conceptKey === conceptKey.eq),
          })),
          delete: vi.fn(async ({ id }: any) => {
            calls.articleDelete.push(id);
            return {};
          }),
        },
      },
    } as any,
  };
}

describe('CourseService.previewRevision', () => {
  it('returns counts without writing to the DB', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: '', mapId: 'm1' },
      { id: 'n2', conceptKey: 'gone', label: 'Gone', description: '', mapId: 'm1' },
    ];
    const existingArticles = [{ id: 'art1', conceptKey: 'gone', compositeMapId: 'cm1' }];
    const newNodes: MapNode[] = [{ id: 1, label: 'A', description: '' }];
    const { client, calls } = fakeClient({ existingNodes, existingArticles });
    const service = new CourseService(client);
    const preview = await service.previewRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: [] });
    expect(preview).toEqual({
      addedNodes: 0,
      removedNodes: 1,
      addedEdges: 0,
      removedEdges: 0,
      articlesToDelete: 1,
    });
    // Critical: no mutations.
    expect(calls.nodeDelete).toHaveLength(0);
    expect(calls.articleDelete).toHaveLength(0);
    expect(calls.nodeCreate).toHaveLength(0);
    expect(calls.edgeDelete).toHaveLength(0);
    expect(calls.edgeCreate).toHaveLength(0);
  });

  it('returns zero counts when nothing changes', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: '', mapId: 'm1' },
    ];
    const newNodes: MapNode[] = [{ id: 1, label: 'A', description: '' }];
    const { client } = fakeClient({ existingNodes });
    const service = new CourseService(client);
    const preview = await service.previewRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: [] });
    expect(preview).toEqual({
      addedNodes: 0, removedNodes: 0, addedEdges: 0, removedEdges: 0, articlesToDelete: 0,
    });
  });
});

describe('CourseService.applyRevision integrity check', () => {
  it('rejects an apply that would create a cycle, before any DB write', async () => {
    const { client, calls } = fakeClient();
    const service = new CourseService(client);
    await expect(
      service.applyRevision({
        mapId: 'm1',
        compositeMapId: 'cm1',
        nodes: [
          { id: 1, label: 'A', description: '' },
          { id: 2, label: 'B', description: '' },
        ],
        edges: [
          { from: 1, to: 2, label: 'has' },
          { from: 2, to: 1, label: 'cycle' },
        ],
      }),
    ).rejects.toThrow(/integrity.*cycle/i);
    expect(calls.nodeDelete).toHaveLength(0);
    expect(calls.nodeCreate).toHaveLength(0);
    expect(calls.edgeDelete).toHaveLength(0);
    expect(calls.edgeCreate).toHaveLength(0);
    expect(calls.articleDelete).toHaveLength(0);
  });

  it('rejects a duplicate-concept-key apply before any DB write', async () => {
    const { client, calls } = fakeClient();
    const service = new CourseService(client);
    await expect(
      service.applyRevision({
        mapId: 'm1',
        compositeMapId: 'cm1',
        nodes: [
          { id: 1, label: 'Root', description: '' },
          { id: 2, label: 'Foo Bar', description: '' },
          { id: 3, label: 'Foo-Bar', description: '' }, // collapses to same key
        ],
        edges: [{ from: 1, to: 2, label: 'has' }, { from: 1, to: 3, label: 'has' }],
      }),
    ).rejects.toThrow(/integrity.*concept.*key/i);
    expect(calls.nodeCreate).toHaveLength(0);
  });
});

describe('CourseService.applyRevision', () => {
  it('inserts new concept keys and deletes removed ones', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: '', mapId: 'm1' },
      { id: 'n2', conceptKey: 'b', label: 'B', description: '', mapId: 'm1' },
    ];
    const newNodes: MapNode[] = [
      { id: 1, label: 'A', description: '' }, // kept (concept key 'a')
      { id: 2, label: 'C', description: '' }, // new (concept key 'c')
    ];
    const newEdges: MapEdge[] = [{ from: 1, to: 2, label: 'has' }];
    const { client, calls } = fakeClient({ existingNodes });
    const service = new CourseService(client);
    const result = await service.applyRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: newEdges });
    expect(calls.nodeCreate.map((n) => n.conceptKey)).toContain('c');
    expect(calls.nodeDelete).toContain('n2');
    expect(result.addedNodes).toBe(1);
    expect(result.removedNodes).toBe(1);
  });

  it('hard-deletes articles attached to removed concept keys', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'gone', label: 'Gone', description: '', mapId: 'm1' },
    ];
    const existingArticles = [{ id: 'art1', conceptKey: 'gone', compositeMapId: 'cm1' }];
    const { client, calls } = fakeClient({ existingNodes, existingArticles });
    const service = new CourseService(client);
    const result = await service.applyRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] });
    expect(calls.articleDelete).toContain('art1');
    expect(result.deletedArticles).toBe(1);
  });

  it('preserves articles for unchanged concept keys', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'kept', label: 'Kept', description: '', mapId: 'm1' },
    ];
    const existingArticles = [{ id: 'art1', conceptKey: 'kept', compositeMapId: 'cm1' }];
    const newNodes: MapNode[] = [{ id: 1, label: 'Kept', description: '' }];
    const { client, calls } = fakeClient({ existingNodes, existingArticles });
    const service = new CourseService(client);
    await service.applyRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: [] });
    expect(calls.articleDelete).toHaveLength(0);
    expect(calls.nodeDelete).toHaveLength(0);
  });

  it('diffs edges by concept-key tuple', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: '', mapId: 'm1' },
      { id: 'n2', conceptKey: 'b', label: 'B', description: '', mapId: 'm1' },
    ];
    const existingEdges = [
      { id: 'e1', from: 'a', to: 'b', label: 'old' }, // tuple (a, b)
    ];
    const newNodes: MapNode[] = [
      { id: 1, label: 'A', description: '' },
      { id: 2, label: 'B', description: '' },
    ];
    const newEdges: MapEdge[] = [{ from: 1, to: 2, label: 'new-label' }]; // same tuple — no change
    const { client, calls } = fakeClient({ existingNodes, existingEdges });
    const service = new CourseService(client);
    await service.applyRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: newEdges });
    // Same (from,to) tuple — no edge create or delete (we currently don't update edge labels in place;
    // that's an acceptable Phase 2 simplification per the spec — labels can be edited via re-revision).
    expect(calls.edgeCreate).toHaveLength(0);
    expect(calls.edgeDelete).toHaveLength(0);
  });

  it('deletes removed edges and creates added ones', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: '', mapId: 'm1' },
      { id: 'n2', conceptKey: 'b', label: 'B', description: '', mapId: 'm1' },
    ];
    const existingEdges = [
      { id: 'e1', from: 'a', to: 'b', label: 'has' }, // tuple (a, b)
    ];
    const newNodes: MapNode[] = [
      { id: 1, label: 'A', description: '' },
      { id: 2, label: 'B', description: '' },
    ];
    const newEdges: MapEdge[] = [{ from: 2, to: 1, label: 'reversed' }]; // tuple (b, a) — different
    const { client, calls } = fakeClient({ existingNodes, existingEdges });
    const service = new CourseService(client);
    await service.applyRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: newEdges });
    expect(calls.edgeDelete).toContain('e1');
    expect(calls.edgeCreate).toHaveLength(1);
    expect(calls.edgeCreate[0]).toMatchObject({
      from: 'b',
      to: 'a',
      compositeMapId: 'cm1',
      mapId: 'm1',
    });
  });
});
