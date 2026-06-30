import { randomUUID } from 'node:crypto';
import { Document } from '@langchain/core/documents';
import type { IVectorStoreService, CreateStoreInput, VectorStoreQueryInput, VectorStoreQueryResult } from '../types';
import { runWrite } from './neo4jClient';

const CHUNK_SIZE = 4000;
const EXTRACTION_MODEL = process.env.GRAPH_EXTRACTION_MODEL ?? 'gpt-4o-mini';

export function normalizeEntityName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function chunkText(text: string): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += CHUNK_SIZE) chunks.push(text.slice(i, i + CHUNK_SIZE));
  return chunks;
}

function newGraphId(): string {
  return 'graph-' + randomUUID();
}

export class GraphRagVectorStoreService implements IVectorStoreService {
  async createStore({ fileUrls }: CreateStoreInput): Promise<string> {
    // Lazy imports: avoid loading heavy @langchain/openai and @langchain/community at module init
    // time. The vectorStore barrel is imported by many pipeline nodes that never call createStore,
    // and @langchain/openai has a broken package subpath that causes import errors in unrelated test
    // suites at collect time.
    const { ChatOpenAI, OpenAIEmbeddings } = await import('@langchain/openai');
    const { LLMGraphTransformer } = await import('@langchain/community/experimental/graph_transformers/llm');

    const graphId = newGraphId();
    const llm = new ChatOpenAI({ model: EXTRACTION_MODEL, temperature: 0 });
    const transformer = new LLMGraphTransformer({ llm }); // open extraction: no allowedNodes/allowedRelationships
    const embeddings = new OpenAIEmbeddings();

    for (const url of fileUrls) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch source ${url}: ${res.status}`);
      const raw = await res.text();
      const fileName = url.split('/').pop() ?? 'source';
      const docs = chunkText(raw).map((c, idx) => new Document({ pageContent: c, metadata: { fileName, page: idx } }));
      const graphDocs = await transformer.convertToGraphDocuments(docs);

      for (const gd of graphDocs) {
        const meta = (gd as any).source?.metadata ?? {};
        const chunkContent = (gd as any).source?.pageContent ?? '';
        const [embedding] = await embeddings.embedDocuments([chunkContent]);

        // Source chunk node
        await runWrite(
          `MERGE (d:Source { graphId: $graphId, fileName: $fileName, page: $page })
           SET d.text = $text`,
          { graphId, fileName: meta.fileName ?? fileName, page: meta.page ?? 0, text: chunkContent },
        );

        for (const node of (gd as any).nodes) {
          await runWrite(
            `MERGE (e:Entity { graphId: $graphId, canonicalId: $canonicalId })
             SET e.name = $name, e.type = $type, e.embedding = $embedding
             WITH e
             MATCH (d:Source { graphId: $graphId, fileName: $fileName, page: $page })
             MERGE (e)-[:MENTIONED_IN { graphId: $graphId }]->(d)`,
            {
              graphId, canonicalId: normalizeEntityName(String(node.id)),
              name: String(node.id), type: node.type ?? 'Entity', embedding,
              fileName: meta.fileName ?? fileName, page: meta.page ?? 0,
            },
          );
        }

        for (const rel of (gd as any).relationships) {
          await runWrite(
            `MATCH (a:Entity { graphId: $graphId, canonicalId: $src })
             MATCH (b:Entity { graphId: $graphId, canonicalId: $tgt })
             MERGE (a)-[r:REL { graphId: $graphId, type: $type }]->(b)`,
            {
              graphId,
              src: normalizeEntityName(String(rel.source.id)),
              tgt: normalizeEntityName(String(rel.target.id)),
              type: rel.type ?? 'RELATED_TO',
            },
          );
        }
      }
    }
    return graphId;
  }

  async deleteStore(_storeId: string): Promise<void> { /* Task 6 */ }
  async query<T = string>(_input: VectorStoreQueryInput<T>): Promise<VectorStoreQueryResult<T>> {
    throw new Error('not implemented'); // Task 5
  }
}
