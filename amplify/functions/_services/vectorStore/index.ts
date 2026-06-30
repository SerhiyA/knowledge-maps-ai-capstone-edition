import { OpenAiVectorStoreService } from './implementations/OpenAiVectorStoreService';
import { GraphRagVectorStoreService } from './implementations/GraphRagVectorStoreService';
import type { IVectorStoreService } from './types';
import { DEFAULT_RAG_MODE, type RagMode } from './ragMode';

const memoized = new Map<RagMode, IVectorStoreService>();

export function getVectorStoreService(mode: RagMode = DEFAULT_RAG_MODE): IVectorStoreService {
  const existing = memoized.get(mode);
  if (existing) return existing;
  const svc = mode === 'GRAPH' ? new GraphRagVectorStoreService() : new OpenAiVectorStoreService();
  memoized.set(mode, svc);
  return svc;
}

export type { IVectorStoreService, SourceCitation, VectorStoreQueryInput, VectorStoreQueryResult } from './types';
export { type RagMode, isRagMode, DEFAULT_RAG_MODE } from './ragMode';
