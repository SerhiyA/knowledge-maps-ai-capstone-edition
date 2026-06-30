import { describe, it, expect, vi, beforeEach } from 'vitest';

const convertMock = vi.fn();
vi.mock('@langchain/community/experimental/graph_transformers/llm', () => ({
  LLMGraphTransformer: class { convertToGraphDocuments = convertMock; },
}));

const embedDocumentsMock = vi.fn(async (xs: string[]) => xs.map(() => [0.1, 0.2]));
vi.mock('@langchain/openai', () => ({
  ChatOpenAI: class {},
  OpenAIEmbeddings: class { embedDocuments = embedDocumentsMock; },
}));
vi.mock('pdf-parse/lib/pdf-parse.js', () => ({ default: vi.fn(async () => ({ text: 'Cells contain mitochondria.' })) }));
const runWriteMock = vi.fn(async (_cypher: string, _params: Record<string, unknown>) => ({ records: [] }));
vi.mock('../implementations/neo4jClient', () => ({ runWrite: runWriteMock, runRead: vi.fn() }));

describe('GraphRagVectorStoreService.createStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
    convertMock.mockResolvedValue([{
      nodes: [{ id: 'Cell', type: 'Concept', properties: {} }, { id: 'Mitochondria', type: 'Organelle', properties: {} }],
      relationships: [{ source: { id: 'Cell' }, target: { id: 'Mitochondria' }, type: 'CONTAINS' }],
      source: { pageContent: 'Cells contain mitochondria.', metadata: { fileName: 'bio.pdf' } },
    }]);
  });

  it('returns a graphId and writes nodes tagged with it', async () => {
    const { GraphRagVectorStoreService } = await import('../implementations/GraphRagVectorStoreService');
    const svc = new GraphRagVectorStoreService();
    const graphId = await svc.createStore({ name: 'bio', fileUrls: ['https://x/bio.pdf'] });
    expect(graphId).toMatch(/^graph-/);
    // every write call carries the graphId param
    const calls = runWriteMock.mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(([, params]) => (params as any).graphId === graphId)).toBe(true);
    // every relationship write (MENTIONED_IN and [r:REL) must carry graphId in the Cypher string
    const relWrites = runWriteMock.mock.calls
      .map(([cypher]) => cypher as string)
      .filter((c) => c.includes('MENTIONED_IN') || c.includes('[r:REL'));
    expect(relWrites.length).toBeGreaterThan(0);
    expect(relWrites.every((c) => c.includes('graphId'))).toBe(true);
    // embedDocuments is called with entity names (not chunk text)
    expect(embedDocumentsMock).toHaveBeenCalledWith(
      expect.arrayContaining(['cell', 'mitochondria']),
    );
  });

  it('normalizeEntityName canonicalizes', async () => {
    const { normalizeEntityName } = await import('../implementations/GraphRagVectorStoreService');
    expect(normalizeEntityName('  Albert   Einstein ')).toBe('albert einstein');
  });
});
