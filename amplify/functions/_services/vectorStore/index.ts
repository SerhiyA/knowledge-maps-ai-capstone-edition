import { OpenAiVectorStoreService } from './implementations/OpenAiVectorStoreService';
import type { IVectorStoreService } from './types';

let memoized: IVectorStoreService | null = null;

/**
 * Returns the active vector-store service. Today only the OpenAI implementation exists;
 * if/when another vendor's vector-store API is supported, this becomes a real factory.
 */
export function getVectorStoreService(): IVectorStoreService {
  if (memoized) return memoized;
  memoized = new OpenAiVectorStoreService();
  return memoized;
}

export type { IVectorStoreService, SourceCitation, VectorStoreQueryInput, VectorStoreQueryResult } from './types';
