import type { z } from 'zod';

export interface SourceCitation {
  fileName: string;
  pageNumber?: number;
  quote: string;
  /** Relevance score from the retriever, normalized to [0, 1] (higher = more relevant).
   *  Optional — older API shapes and certain chunk types omit it. Used for filtering
   *  BEFORE article composition; not persisted.
   *  ADAPTER CONTRACT: vendor implementations MUST normalize their native scores into
   *  this range. The score-threshold filter in `generateAgenticArticle` compares against
   *  [0, 1] thresholds and would silently misfire if an adapter passed a different scale. */
  score?: number;
  /** Untruncated chunk text. `quote` is the storage/display version (capped at 400 chars).
   *  `fullText` exists only inside the in-memory pipeline so quality-gate stages (score
   *  threshold, LLM judge) can reason over the full content. Stripped before persistence. */
  fullText?: string;
}

export interface CreateStoreInput {
  name: string;
  fileUrls: string[];
}

export interface VectorStoreQueryInput<T = string> {
  storeId: string;
  prompt: string;
  model: string;
  /** Optional Zod schema. When provided, the result is parsed and validated. Otherwise raw text. */
  schema?: z.ZodSchema<T>;
  maxOutputTokens?: number;
}

export interface VectorStoreQueryResult<T = string> {
  output: T;
  citations: SourceCitation[];
}

export interface IVectorStoreService {
  /** Create a vector store and ingest the given file URLs. Returns the store id. */
  createStore(input: CreateStoreInput): Promise<string>;

  /** Delete a vector store and all its files. Errors are swallowed (best-effort cleanup). */
  deleteStore(storeId: string): Promise<void>;

  /**
   * Retrieval-augmented generation in a single call: the model is given the prompt plus
   * access to the vector store, decides what to retrieve, and emits an answer. Returns
   * the model's output and the citations the retriever surfaced.
   */
  query<T = string>(input: VectorStoreQueryInput<T>): Promise<VectorStoreQueryResult<T>>;
}
