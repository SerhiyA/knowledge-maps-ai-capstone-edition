import type { SourceCitation } from '../types';

const QUOTE_CAP = 400;
const HOP_DECAY = 0.15;

export interface GraphSourceChunk {
  fileName: string;
  page?: number;
  text: string;
  similarity: number;
  hopDistance: number;
}

export function normalizeScore(similarity: number, hopDistance: number): number {
  const decayed = similarity - HOP_DECAY * Math.max(0, hopDistance);
  return Math.min(1, Math.max(0, decayed));
}

export function toCitations(chunks: GraphSourceChunk[]): SourceCitation[] {
  // Sort descending by normalised score so the highest-scored duplicate wins when deduping.
  // (Neo4j RETURN order is not guaranteed, so insertion order is unreliable.)
  const sorted = [...chunks].sort(
    (a, b) => normalizeScore(b.similarity, b.hopDistance) - normalizeScore(a.similarity, a.hopDistance),
  );
  const seen = new Set<string>();
  const out: SourceCitation[] = [];
  for (const chunk of sorted) {
    const quote = chunk.text.slice(0, QUOTE_CAP);
    const key = `${chunk.fileName}::${quote}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      fileName: chunk.fileName,
      pageNumber: chunk.page,
      quote,
      fullText: chunk.text,
      score: normalizeScore(chunk.similarity, chunk.hopDistance),
    });
  }
  return out;
}
