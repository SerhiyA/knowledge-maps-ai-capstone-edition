import { describe, it, expect, vi, beforeEach } from 'vitest';
const runWriteMock = vi.fn(async () => ({ records: [] }));
vi.mock('../implementations/neo4jClient', () => ({ runWrite: runWriteMock, runRead: vi.fn() }));

describe('deleteStore', () => {
  beforeEach(() => vi.clearAllMocks());
  it('detach-deletes all nodes for the graphId', async () => {
    const { GraphRagVectorStoreService } = await import('../implementations/GraphRagVectorStoreService');
    await new GraphRagVectorStoreService().deleteStore('graph-9');
    expect(runWriteMock).toHaveBeenCalledWith(expect.stringContaining('DETACH DELETE'), { graphId: 'graph-9' });
  });
  it('swallows errors (best effort)', async () => {
    runWriteMock.mockRejectedValueOnce(new Error('down'));
    const { GraphRagVectorStoreService } = await import('../implementations/GraphRagVectorStoreService');
    await expect(new GraphRagVectorStoreService().deleteStore('graph-9')).resolves.toBeUndefined();
  });
});
