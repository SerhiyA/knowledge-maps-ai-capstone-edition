import OpenAI from 'openai';
import type {
  CreateStoreInput,
  IVectorStoreService,
  SourceCitation,
  VectorStoreQueryInput,
  VectorStoreQueryResult,
} from '../types';

// Vector-store ingestion typically completes in 5–30 s for the PDF sizes we upload.
// 120 attempts × 1 s = 2 min cap — generous, but bounded so a stuck ingestion fails fast
// with a clear error instead of riding the Lambda timeout to OOM/billing surprises.
const INGESTION_POLL_INTERVAL_MS = 1000;
const INGESTION_MAX_ATTEMPTS = 120;

export class OpenAiVectorStoreService implements IVectorStoreService {
  private openai: OpenAI;

  constructor(apiKey?: string) {
    const resolvedKey = apiKey || process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
    if (!resolvedKey) throw new Error('OpenAI API key is not configured');
    this.openai = new OpenAI({ apiKey: resolvedKey });
  }

  private async waitForIngestion(storeId: string): Promise<void> {
    for (let attempt = 0; attempt < INGESTION_MAX_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, INGESTION_POLL_INTERVAL_MS));
      const store = await this.openai.vectorStores.retrieve(storeId);
      if (store.status !== 'in_progress') return;
    }
    const totalSeconds = (INGESTION_MAX_ATTEMPTS * INGESTION_POLL_INTERVAL_MS) / 1000;
    throw new Error(`Vector store ${storeId} ingestion did not complete within ${totalSeconds}s`);
  }

  async createStore({ name, fileUrls }: CreateStoreInput): Promise<string> {
    const vectorStore = await this.openai.vectorStores.create({ name });

    for (const url of fileUrls) {
      const response = await fetch(url);
      const blob = await response.blob();
      const urlPath = new URL(url).pathname;
      const filename = urlPath.split('/').pop() || 'document.pdf';

      const file = await this.openai.files.create({
        file: new File([blob], filename),
        purpose: 'assistants',
      });

      await this.openai.vectorStores.files.create(vectorStore.id, { file_id: file.id });
    }

    await this.waitForIngestion(vectorStore.id);
    return vectorStore.id;
  }

  async deleteStore(storeId: string): Promise<void> {
    const files = await this.openai.vectorStores.files.list(storeId);
    for await (const file of files) {
      await this.openai.files.delete(file.id).catch(() => { /* best-effort */ });
    }
    await this.openai.vectorStores.delete(storeId).catch(() => { /* best-effort */ });
  }

  async query<T = string>(input: VectorStoreQueryInput<T>): Promise<VectorStoreQueryResult<T>> {
    const { storeId, prompt, model, schema, maxOutputTokens = 10000 } = input;

    const response = await this.openai.responses.create({
      model,
      input: prompt,
      tools: [{
        type: 'file_search' as any,
        vector_store_ids: [storeId],
      }],
      tool_choice: { type: 'file_search' as any } as any,
      include: ['file_search_call.results' as any],
      max_output_tokens: maxOutputTokens,
    });

    const text = response.output_text || '';

    // Parse citations from both file_search_call results and message annotations.
    const citations = extractCitations(response);

    if (!schema) {
      return { output: text as unknown as T, citations };
    }

    if (!text) throw new Error('OpenAI vector-store query returned empty output');
    const parsed = parseLlmJson(text);
    return { output: schema.parse(parsed), citations };
  }
}

/**
 * The OpenAI Responses API returns retrieval data via two paths:
 *   1. `file_search_call.results[]` — the actual chunks the retriever fetched (filename + text + score)
 *   2. `message.content[*].annotations[]` — `file_citation` entries the model cited inline
 * We pull from both, dedupe, and truncate quotes for storage.
 *
 * Exported for unit testing only — treat as package-internal.
 */
export function extractCitations(response: any): SourceCitation[] {
  const citations: SourceCitation[] = [];
  const seen = new Set<string>();

  const addCitation = (
    fileName: string,
    quote: string,
    fullText: string,
    score: number | undefined,
  ) => {
    if (!quote || !fileName || fileName === 'unknown') return;
    const truncated = quote.length > 400 ? quote.slice(0, 400).trim() + '…' : quote;
    const key = `${fileName}::${truncated}`;
    if (seen.has(key)) return;
    seen.add(key);
    citations.push({
      fileName,
      quote: truncated,
      ...(score !== undefined ? { score } : {}),
      ...(fullText && fullText !== truncated ? { fullText } : {}),
    });
  };

  if (!Array.isArray(response.output)) return citations;

  for (const item of response.output) {
    if (item?.type === 'file_search_call' && Array.isArray(item.results)) {
      for (const result of item.results) {
        const text = (result?.text || '').trim();
        addCitation(
          (result?.filename || '').trim(),
          text,
          text,
          typeof result?.score === 'number' ? result.score : undefined,
        );
      }
      continue;
    }
    if (item?.type === 'message' && Array.isArray(item.content)) {
      for (const contentPart of item.content) {
        if (contentPart?.type !== 'output_text') continue;
        const annotations = contentPart?.annotations;
        if (!Array.isArray(annotations)) continue;
        for (const annotation of annotations) {
          if (annotation?.type !== 'file_citation') continue;
          const fileName: string = (annotation?.filename || '').trim();
          if (!fileName) continue;
          const fullText: string = (contentPart?.text || '').trim();
          const quote = fullText.slice(0, 400).trim();
          // Annotation path lacks score and chunk-level text. Leave both undefined.
          addCitation(fileName, quote || fileName, '', undefined);
        }
      }
    }
  }

  return citations;
}

/** Parse JSON from an LLM response, tolerating markdown code fences. */
function parseLlmJson(raw: string): unknown {
  let text = raw.trim();
  const fenceMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/);
  if (fenceMatch) text = fenceMatch[1].trim();
  return JSON.parse(text);
}
