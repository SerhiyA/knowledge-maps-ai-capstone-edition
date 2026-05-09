import { describe, it, expect, vi } from 'vitest';
import { runInstructionCompliance } from '.././instructionCompliance';
import type { GeneratedMap } from '../../graph/state';
import type { IAiApiService } from '../../../_services/aiApi/types';

const before: GeneratedMap = { nodes: [{ id: 1, label: 'A', description: 'a' }], edges: [] };
const after: GeneratedMap = { nodes: [
  { id: 1, label: 'A', description: 'a' },
  { id: 2, label: 'B', description: 'b' },
], edges: [{ from: 1, to: 2, label: 'has' }] };

function fakeAi(response: unknown) {
  const sendPrompt = vi.fn(async () => response) as unknown as IAiApiService['sendPrompt'];
  return {
    sendPrompt,
    generateGraph: vi.fn(),
    generateArticle: vi.fn(),
  } satisfies IAiApiService;
}

describe('runInstructionCompliance', () => {
  it('returns parsed result when LLM output is well-formed', async () => {
    const ai = fakeAi({ followed: true, addressed: ['add B'], missing: [], notes: 'added' });
    const result = await runInstructionCompliance({
      instruction: 'add a node B',
      previousMap: before,
      revisedMap: after,
    }, { aiService: ai });
    expect(result).toEqual({ followed: true, addressed: ['add B'], missing: [], notes: 'added' });
  });

  it('returns advisory unfollowed result when LLM output is malformed', async () => {
    const ai = fakeAi({ junk: true });
    const result = await runInstructionCompliance({
      instruction: 'x', previousMap: before, revisedMap: after,
    }, { aiService: ai });
    expect(result.followed).toBe(false);
    expect(result.notes).toMatch(/parse|invalid|fallback/i);
  });
});
