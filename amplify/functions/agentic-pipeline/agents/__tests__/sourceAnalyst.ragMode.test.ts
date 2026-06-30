import { describe, it, expect, vi, beforeEach } from 'vitest';
const queryMock = vi.fn(async () => ({ output: { keyConcepts: [], suggestedStructure: [] }, citations: [] }));
const getServiceMock = vi.fn(() => ({ query: queryMock, createStore: vi.fn(), deleteStore: vi.fn() }));
vi.mock('../../../_services/vectorStore', () => ({ getVectorStoreService: getServiceMock }));
vi.mock('../../../_shared/utils/agenticMessages', () => ({ writeMessage: vi.fn() }));
vi.mock('../../prompts/sourceAnalystPrompt', () => ({ buildSourceAnalystPrompt: () => 'p' }));
vi.mock('../../utils/aiClient', () => ({ AgenticModels: { sourceAnalyst: 'm' } }));

describe('sourceAnalystNode ragMode', () => {
  beforeEach(() => vi.clearAllMocks());
  it('selects engine from state.ragMode', async () => {
    const { sourceAnalystNode } = await import('../sourceAnalyst');
    await sourceAnalystNode({ vectorStoreId: 'v', generationBrief: {}, sessionId: 's', ragMode: 'GRAPH' } as any);
    expect(getServiceMock).toHaveBeenCalledWith('GRAPH');
  });
});
