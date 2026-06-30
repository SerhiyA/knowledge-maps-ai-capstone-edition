import { describe, it, expect, vi, beforeEach } from 'vitest';

const createStoreMock = vi.fn(async () => 'store-x');
const getServiceMock = vi.fn(() => ({ createStore: createStoreMock, deleteStore: vi.fn(), query: vi.fn() }));
vi.mock('../../../_services/vectorStore', () => ({ getVectorStoreService: getServiceMock }));
vi.mock('../../../_shared/amplifyData', () => ({
  getAmplifyDataClient: () => ({ models: { Course: { update: vi.fn() } } }),
}));
vi.mock('$amplify/env/agentic-pipeline', () => ({ env: { COURSE_ASSETS_BUCKET_NAME: 'b' } }), { virtual: true });
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: vi.fn(async () => 'https://signed') }));
vi.mock('@aws-sdk/client-s3', () => ({ S3Client: class {}, GetObjectCommand: class {} }));

describe('resolveVectorStore ragMode', () => {
  beforeEach(() => vi.clearAllMocks());
  it('selects the GRAPH engine when ragMode=GRAPH', async () => {
    const { resolveVectorStore } = await import('../vectorStore');
    await resolveVectorStore({ sessionId: 's', assetPaths: ['a.pdf'], courseId: 'c', ragMode: 'GRAPH' });
    expect(getServiceMock).toHaveBeenCalledWith('GRAPH');
  });
});
