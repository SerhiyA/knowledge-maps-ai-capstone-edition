import { describe, it, expect, vi } from 'vitest';
import { runUserEditPatcher } from '.././userEditPatcher';
import type { GeneratedMap } from '../../graph/state';
import type { IAiApiService } from '../../../_services/aiApi/types';

const currentMap: GeneratedMap = {
  nodes: [{ id: 1, label: 'A', description: 'a' }, { id: 2, label: 'B', description: 'b' }],
  edges: [{ from: 1, to: 2, label: 'has' }],
};

const generated = {
  nodes: [
    { id: 1, label: 'A', description: 'a' },
    { id: 2, label: 'B', description: 'b' },
    { id: 3, label: 'C', description: 'c' },
  ],
  edges: [
    { from: 1, to: 2, label: 'has' },
    { from: 1, to: 3, label: 'has' },
  ],
};

function fakeAi(graphResp: unknown) {
  const generateGraph = vi.fn(async () => graphResp) as unknown as IAiApiService['generateGraph'];
  return {
    sendPrompt: vi.fn(),
    generateGraph,
    generateArticle: vi.fn(),
  } satisfies IAiApiService;
}

describe('runUserEditPatcher', () => {
  it('returns the patched map produced by the AI service', async () => {
    const ai = fakeAi(generated);
    const result = await runUserEditPatcher({
      currentMap,
      instruction: 'add a node C as a child of A',
      brief: null,
    }, { aiService: ai });
    expect(result.nodes).toHaveLength(3);
    expect(result.edges).toHaveLength(2);
    expect(ai.generateGraph).toHaveBeenCalledTimes(1);
    const calls = (ai.generateGraph as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][0]).toContain('add a node C');
  });

  it('throws when the AI service throws (so caller can mark error)', async () => {
    const ai = fakeAi(null);
    (ai.generateGraph as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));
    await expect(runUserEditPatcher({ currentMap, instruction: 'x', brief: null }, { aiService: ai })).rejects.toThrow('boom');
  });
});
