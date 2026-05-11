import { describe, it, expect } from 'vitest';
import { extractCitations } from '../implementations/OpenAiVectorStoreService';

describe('extractCitations', () => {
  it('captures score from file_search_call results when present', () => {
    const response = {
      output: [
        {
          type: 'file_search_call',
          results: [
            { filename: 'book.pdf', text: 'A long passage about ethics.', score: 0.85 },
            { filename: 'book.pdf', text: 'Another passage.', score: 0.42 },
          ],
        },
      ],
    };
    const result = extractCitations(response);
    expect(result).toHaveLength(2);
    expect(result[0].score).toBe(0.85);
    expect(result[1].score).toBe(0.42);
  });

  it('leaves score undefined when not present on the chunk', () => {
    const response = {
      output: [{ type: 'file_search_call', results: [{ filename: 'book.pdf', text: 'No score here.' }] }],
    };
    const result = extractCitations(response);
    expect(result).toHaveLength(1);
    expect(result[0].score).toBeUndefined();
  });

  it('exposes fullText for chunks longer than 400 chars while quote stays truncated', () => {
    const longText = 'A'.repeat(800);
    const response = {
      output: [{ type: 'file_search_call', results: [{ filename: 'book.pdf', text: longText, score: 0.7 }] }],
    };
    const result = extractCitations(response);
    expect(result).toHaveLength(1);
    expect(result[0].fullText).toBe(longText);
    expect(result[0].quote.length).toBeLessThan(longText.length);
    expect(result[0].quote.endsWith('…')).toBe(true);
  });

  it('omits fullText when chunk fits within the truncation limit (no duplication needed)', () => {
    const shortText = 'Short passage.';
    const response = {
      output: [{ type: 'file_search_call', results: [{ filename: 'book.pdf', text: shortText, score: 0.7 }] }],
    };
    const result = extractCitations(response);
    expect(result[0].fullText).toBeUndefined();
    expect(result[0].quote).toBe(shortText);
  });

  it('annotation path produces citations without score or fullText (info not available)', () => {
    const response = {
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: 'Inline cited content.',
              annotations: [{ type: 'file_citation', filename: 'book.pdf' }],
            },
          ],
        },
      ],
    };
    const result = extractCitations(response);
    expect(result).toHaveLength(1);
    expect(result[0].score).toBeUndefined();
    expect(result[0].fullText).toBeUndefined();
  });

  it('dedupes by fileName + truncated quote', () => {
    const response = {
      output: [
        {
          type: 'file_search_call',
          results: [
            { filename: 'book.pdf', text: 'Same passage.', score: 0.7 },
            { filename: 'book.pdf', text: 'Same passage.', score: 0.5 },
          ],
        },
      ],
    };
    const result = extractCitations(response);
    expect(result).toHaveLength(1);
  });
});
