import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';

const runReadMock = vi.fn();
vi.mock('../implementations/neo4jClient', () => ({ runRead: runReadMock, runWrite: vi.fn() }));
const invokeMock = vi.fn();
const structuredInvokeMock = vi.fn();
vi.mock('@langchain/openai', () => ({
  ChatOpenAI: class {
    invoke = invokeMock;
    withStructuredOutput() { return { invoke: structuredInvokeMock }; }
  },
  OpenAIEmbeddings: class { embedQuery = vi.fn(async () => [0.1, 0.2]); },
}));

describe('GraphRagVectorStoreService.query', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // neo4j returns one source chunk reachable from a seed entity.
    // hop: 0 means a direct mention (length(path) - 1 = 0 after the off-by-one fix).
    runReadMock.mockResolvedValue({
      records: [{
        get: (k: string) => ({ fileName: 'bio.pdf', page: 1, text: 'Mitochondria make ATP.', similarity: 0.77, hop: 0 }[k]),
      }],
    });
  });

  it('returns text output and citations from traversed chunks', async () => {
    invokeMock.mockResolvedValue({ content: 'Answer about mitochondria.' });
    const { GraphRagVectorStoreService } = await import('../implementations/GraphRagVectorStoreService');
    const svc = new GraphRagVectorStoreService();
    const r = await svc.query({ storeId: 'graph-1', prompt: 'mitochondria?', model: 'gpt-4o-mini' });
    expect(r.output).toContain('mitochondria');
    expect(r.citations[0]).toMatchObject({ fileName: 'bio.pdf', quote: 'Mitochondria make ATP.' });
    // hop 0 = direct mention; score must equal raw similarity (no decay applied)
    expect(r.citations[0].score).toBeCloseTo(0.77);
    expect(r.citations[0].score).toBeLessThanOrEqual(1);
  });

  it('uses structured output when a schema is provided', async () => {
    structuredInvokeMock.mockResolvedValue({ keyConcepts: [] });
    const { GraphRagVectorStoreService } = await import('../implementations/GraphRagVectorStoreService');
    const svc = new GraphRagVectorStoreService();
    const schema = z.object({ keyConcepts: z.array(z.any()) });
    const r = await svc.query({ storeId: 'graph-1', prompt: 'x', model: 'gpt-4o-mini', schema });
    expect(structuredInvokeMock).toHaveBeenCalled();
    expect(r.output).toEqual({ keyConcepts: [] });
  });
});
