import { describe, it, expect } from 'vitest';
import { toCitations, normalizeScore } from '../implementations/graphCitations';

describe('normalizeScore', () => {
  it('clamps to [0,1]', () => {
    expect(normalizeScore(1.4, 0)).toBe(1);
    expect(normalizeScore(-0.2, 0)).toBe(0);
  });
  it('decays 0.15 per hop beyond the first', () => {
    expect(normalizeScore(0.9, 0)).toBeCloseTo(0.9);
    expect(normalizeScore(0.9, 2)).toBeCloseTo(0.6); // 0.9 - 0.15*2
  });
});

describe('toCitations', () => {
  it('maps chunk fields and truncates quote to 400 chars', () => {
    const long = 'x'.repeat(500);
    const [c] = toCitations([{ fileName: 'a.pdf', page: 3, text: long, similarity: 0.8, hopDistance: 0 }]);
    expect(c.fileName).toBe('a.pdf');
    expect(c.pageNumber).toBe(3);
    expect(c.quote.length).toBe(400);
    expect(c.fullText).toBe(long);
    expect(c.score).toBeCloseTo(0.8);
  });
  it('dedupes identical fileName+quote', () => {
    const chunk = { fileName: 'a.pdf', text: 'hello', similarity: 0.5, hopDistance: 0 };
    expect(toCitations([chunk, { ...chunk }])).toHaveLength(1);
  });
  it('keeps highest-scored duplicate when fileName+quote match', () => {
    const chunks = [
      { fileName: 'a.pdf', text: 'hello', similarity: 0.5, hopDistance: 2 }, // score: 0.5 - 0.15*2 = 0.2
      { fileName: 'a.pdf', text: 'hello', similarity: 0.9, hopDistance: 0 }, // score: 0.9 (higher)
    ];
    const result = toCitations(chunks);
    expect(result).toHaveLength(1);
    expect(result[0].score).toBeCloseTo(0.9);
  });
});
