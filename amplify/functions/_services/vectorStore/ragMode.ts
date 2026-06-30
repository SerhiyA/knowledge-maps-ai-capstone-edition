export type RagMode = 'VECTOR' | 'GRAPH';

export function isRagMode(x: unknown): x is RagMode {
  return x === 'VECTOR' || x === 'GRAPH';
}

export const DEFAULT_RAG_MODE: RagMode = 'VECTOR';
