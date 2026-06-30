import { describe, it, expect } from 'vitest';

const run = process.env.RUN_NEO4J_IT === '1';

describe.skipIf(!run)('graph rag integration', () => {
  it('ingests then retrieves a citation', async () => {
    const { GraphRagVectorStoreService } = await import('../implementations/GraphRagVectorStoreService');
    const svc = new GraphRagVectorStoreService();
    const id = await svc.createStore({ name: 'it', fileUrls: [process.env.IT_PDF_URL!] });
    const r = await svc.query({ storeId: id, prompt: 'key concept?', model: 'gpt-4o-mini' });
    expect(r.citations.length).toBeGreaterThan(0);
    await svc.deleteStore(id);
  }, 120_000);
});
