import { describe, it, expect, vi } from 'vitest';
import { classifyArticleRefinementIntent } from '../classifyArticleRefinementIntent';
import type { IAiApiService } from '../../../_services/aiApi/types';

function fakeAi(response: unknown): IAiApiService {
  return {
    sendPrompt: vi.fn(async () => response) as unknown as IAiApiService['sendPrompt'],
    generateGraph: vi.fn(),
    generateArticle: vi.fn(),
  } satisfies IAiApiService;
}

describe('classifyArticleRefinementIntent', () => {
  it('returns the LLM intent when valid', async () => {
    const ai = fakeAi({ intent: 'decline', reason: 'user said no' });
    const result = await classifyArticleRefinementIntent(
      { instruction: 'no, this is fine', articleLabel: 'Data Preprocessing' },
      { aiService: ai },
    );
    expect(result).toBe('decline');
  });

  it('returns refine when LLM picks refine', async () => {
    const ai = fakeAi({ intent: 'refine', reason: 'wants section removed' });
    const result = await classifyArticleRefinementIntent(
      { instruction: 'remove the formulas section', articleLabel: 'Data Preprocessing' },
      { aiService: ai },
    );
    expect(result).toBe('refine');
  });

  it('falls back to refine on parse failure (fail-open)', async () => {
    const ai = fakeAi({ junk: 'not the right shape' });
    const result = await classifyArticleRefinementIntent(
      { instruction: 'no thanks', articleLabel: 'Data Preprocessing' },
      { aiService: ai },
    );
    expect(result).toBe('refine');
  });

  it('passes the instruction and label into the prompt', async () => {
    const sendPrompt = vi.fn(async () => ({ intent: 'decline' as const, reason: 'x' })) as any;
    const ai = { sendPrompt, generateGraph: vi.fn(), generateArticle: vi.fn() } as IAiApiService;
    await classifyArticleRefinementIntent(
      { instruction: 'all good', articleLabel: 'Ethics' },
      { aiService: ai },
    );
    const promptArg = sendPrompt.mock.calls[0][0] as string;
    expect(promptArg).toContain('all good'); // contains the instruction
    expect(promptArg).toContain('Ethics');
  });
});
