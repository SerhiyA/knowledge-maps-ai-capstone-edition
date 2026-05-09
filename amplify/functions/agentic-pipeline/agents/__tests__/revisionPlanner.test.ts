import { describe, it, expect, vi } from 'vitest';
import { runRevisionPlanner } from '.././revisionPlanner';
import type { GeneratedMap } from '../../graph/state';
import type { IAiApiService } from '../../../_services/aiApi/types';

const map: GeneratedMap = {
  nodes: [
    { id: 1, label: 'Root', description: 'r' },
    { id: 2, label: 'Child', description: 'c' },
  ],
  edges: [{ from: 1, to: 2, label: 'has' }],
};

function fakeAi(response: unknown) {
  const sendPrompt = vi.fn(async () => response) as unknown as IAiApiService['sendPrompt'];
  return {
    sendPrompt,
    generateGraph: vi.fn(),
    generateArticle: vi.fn(),
  } satisfies IAiApiService;
}

describe('runRevisionPlanner', () => {
  it('returns the LLM plan when valid', async () => {
    const ai = fakeAi({ strategy: 'patch', sourceAnalysisNeeded: false, reason: 'rename only' });
    const plan = await runRevisionPlanner({
      currentMap: map,
      instruction: 'rename Child to Subroot',
      hasVectorStore: false,
      isChildMap: false,
    }, { aiService: ai });
    expect(plan).toEqual({ strategy: 'patch', sourceAnalysisNeeded: false, reason: 'rename only' });
    expect(ai.sendPrompt).toHaveBeenCalledTimes(1);
  });

  it('falls back to regenerate when LLM output is malformed', async () => {
    const ai = fakeAi({ wrong: 'shape' });
    const plan = await runRevisionPlanner({
      currentMap: map,
      instruction: 'something',
      hasVectorStore: false,
      isChildMap: false,
    }, { aiService: ai });
    expect(plan.strategy).toBe('regenerate');
    expect(plan.reason).toMatch(/fallback|invalid/i);
  });
});
