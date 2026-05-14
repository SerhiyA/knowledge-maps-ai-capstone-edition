import { describe, it, expect, vi } from 'vitest';
import { filterCitationsByRelevance } from '../filterCitationsByRelevance';
import type { IAiApiService } from '../../../_services/aiApi/types';
import type { SourceCitation } from '../../../_services/vectorStore';

function fakeAi(response: unknown): IAiApiService {
  return {
    sendPrompt: vi.fn(async () => response) as unknown as IAiApiService['sendPrompt'],
    generateGraph: vi.fn(),
    generateArticle: vi.fn(),
  } satisfies IAiApiService;
}

const citations: SourceCitation[] = [
  { fileName: 'book.pdf', quote: 'Real content about ethics.' },
  { fileName: 'book.pdf', quote: 'Chapter 5 ........... 88' }, // TOC noise
  { fileName: 'book.pdf', quote: 'ethics — see chapters 3, 5, 11' }, // vocab/index noise
];

describe('filterCitationsByRelevance', () => {
  it('keeps the citations the LLM marked as relevant', async () => {
    const ai = fakeAi({ keep: [1], reason: 'only #1 is real content' });
    const result = await filterCitationsByRelevance(
      citations,
      { topic: 'Ethics', description: 'Moral philosophy' },
      { aiService: ai },
    );
    expect(result).toHaveLength(1);
    expect(result[0].quote).toBe('Real content about ethics.');
  });

  it('keeps everything when the LLM says all are relevant', async () => {
    const ai = fakeAi({ keep: [1, 2, 3], reason: 'all relevant' });
    const result = await filterCitationsByRelevance(
      citations,
      { topic: 'Ethics', description: 'Moral philosophy' },
      { aiService: ai },
    );
    expect(result).toHaveLength(3);
  });

  it('returns empty when the LLM keeps nothing', async () => {
    const ai = fakeAi({ keep: [], reason: 'all noise' });
    const result = await filterCitationsByRelevance(
      citations,
      { topic: 'Ethics', description: 'Moral philosophy' },
      { aiService: ai },
    );
    expect(result).toEqual([]);
  });

  it('fail-open: malformed LLM output returns all input citations unchanged', async () => {
    const ai = fakeAi({ junk: 'wrong shape' });
    const result = await filterCitationsByRelevance(
      citations,
      { topic: 'Ethics', description: 'Moral philosophy' },
      { aiService: ai },
    );
    expect(result).toEqual(citations);
  });

  it('fail-open: LLM throws → returns all input citations', async () => {
    const ai = fakeAi(null);
    (ai.sendPrompt as any).mockRejectedValueOnce(new Error('boom'));
    const result = await filterCitationsByRelevance(
      citations,
      { topic: 'Ethics', description: 'Moral philosophy' },
      { aiService: ai },
    );
    expect(result).toEqual(citations);
  });

  it('skips the LLM call entirely when input is empty', async () => {
    const sendPrompt = vi.fn();
    const ai = { sendPrompt, generateGraph: vi.fn(), generateArticle: vi.fn() } as unknown as IAiApiService;
    const result = await filterCitationsByRelevance(
      [],
      { topic: 'Ethics', description: 'd' },
      { aiService: ai },
    );
    expect(result).toEqual([]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  it('uses fullText in the prompt when available, falls back to quote otherwise', async () => {
    const sendPrompt = vi.fn(async () => ({ keep: [1], reason: 'ok' })) as any;
    const ai = { sendPrompt, generateGraph: vi.fn(), generateArticle: vi.fn() } as IAiApiService;
    const withFull: SourceCitation[] = [
      { fileName: 'a.pdf', quote: 'short truncated', fullText: 'much longer untruncated chunk text here' },
      { fileName: 'b.pdf', quote: 'only quote, no fullText' },
    ];
    await filterCitationsByRelevance(withFull, { topic: 'X', description: 'd' }, { aiService: ai });
    const promptArg = sendPrompt.mock.calls[0][0] as string;
    expect(promptArg).toContain('much longer untruncated chunk text here');
    expect(promptArg).toContain('only quote, no fullText');
  });

  it('prompt includes guidance against LLM-prose, bare-heading, and non-dotted TOC noise', async () => {
    const sendPrompt = vi.fn(async () => ({ keep: [1], reason: 'ok' })) as any;
    const ai = { sendPrompt, generateGraph: vi.fn(), generateArticle: vi.fn() } as IAiApiService;
    await filterCitationsByRelevance(
      [{ fileName: 'book.pdf', quote: 'anything' }],
      { topic: 'X', description: 'd' },
      { aiService: ai },
    );
    const prompt = sendPrompt.mock.calls[0][0] as string;
    // LLM-assistant prose
    expect(prompt).toMatch(/assistant|AI[- ]generated|model response|"Here'?s/i);
    // Bare section heading without body
    expect(prompt).toMatch(/heading[- ]?only|bare heading|section heading without/i);
    // Non-dotted TOC row
    expect(prompt).toMatch(/non[- ]?dotted|without dots|TOC row/i);
    // Multi-line contents block
    expect(prompt).toMatch(/multi[- ]?line|contents block|table of contents block/i);
  });

  it('drops invalid kept indices (out of range / non-integer) — defensive parse', async () => {
    const ai = fakeAi({ keep: [1, 99, 0, -1, 2.5], reason: 'mixed' });
    const result = await filterCitationsByRelevance(
      citations,
      { topic: 'X', description: 'd' },
      { aiService: ai },
    );
    // Only index 1 is valid (1-indexed, in range, integer).
    expect(result).toHaveLength(1);
    expect(result[0]).toBe(citations[0]);
  });
});
