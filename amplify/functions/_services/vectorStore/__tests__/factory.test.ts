import { describe, it, expect, vi } from 'vitest';

vi.mock('../implementations/OpenAiVectorStoreService', () => ({
  OpenAiVectorStoreService: class { kind = 'vector'; },
}));
vi.mock('../implementations/GraphRagVectorStoreService', () => ({
  GraphRagVectorStoreService: class { kind = 'graph'; },
}));

describe('getVectorStoreService', () => {
  it('returns the vector engine by default', async () => {
    const { getVectorStoreService } = await import('../index');
    expect((getVectorStoreService() as any).kind).toBe('vector');
  });
  it('returns the graph engine for GRAPH', async () => {
    const { getVectorStoreService } = await import('../index');
    expect((getVectorStoreService('GRAPH') as any).kind).toBe('graph');
  });
  it('memoizes per mode', async () => {
    const { getVectorStoreService } = await import('../index');
    expect(getVectorStoreService('GRAPH')).toBe(getVectorStoreService('GRAPH'));
  });
});
