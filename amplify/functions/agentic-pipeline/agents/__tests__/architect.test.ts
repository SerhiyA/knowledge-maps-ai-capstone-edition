import { describe, it, expect, vi } from 'vitest';
import { architectNode } from '.././architect';
import type { GeneratedMap } from '../../graph/state';

// Mock the writeMessage util so the test doesn't try to hit AppSync.
vi.mock('../../../_shared/utils/agenticMessages', () => ({
  writeMessage: vi.fn(async () => {}),
}));

// Mock the AI service factory.
const generateGraphMock = vi.fn();
vi.mock('../../utils/aiClient', () => ({
  AgenticModels: { architect: 'architect-model' },
  getAgenticAiService: () => ({
    sendPrompt: vi.fn(),
    generateGraph: generateGraphMock,
    generateArticle: vi.fn(),
  }),
}));

const previousMap: GeneratedMap = {
  nodes: [
    { id: 1, label: 'Foundations', description: 'root' },
    { id: 2, label: 'Child', description: 'c' },
  ],
  edges: [{ from: 1, to: 2, label: 'has' }],
};

const generated = {
  nodes: [
    { id: 1, label: 'Foundations', description: 'root' },
    { id: 2, label: 'Child', description: 'c' },
    { id: 3, label: 'Sibling', description: 's' },
  ],
  edges: [
    { from: 1, to: 2, label: 'has' },
    { from: 1, to: 3, label: 'has' },
  ],
};

describe('architectNode (revision regeneration path)', () => {
  it('synthesises a brief from previousMap + userRevisionInstruction when generationBrief is null', async () => {
    generateGraphMock.mockResolvedValueOnce(generated);

    const result = await architectNode({
      generationBrief: null,
      previousMap,
      userRevisionInstruction: 'add a sibling node',
      sourceAnalysis: null,
      parentConceptKey: null,
      validationResult: null,
      patchAttempts: 0,
      sessionId: 's1',
    } as any);

    expect(result.error).toBeUndefined();
    expect(result.generatedMap).toEqual(generated);
    // Confirm the prompt actually contained the revision instruction (sanity check the prompt was built with revision context).
    const promptArg = generateGraphMock.mock.calls[0][0] as string;
    expect(promptArg).toContain('USER REVISION INSTRUCTION');
    expect(promptArg).toContain('add a sibling node');
  });

  it('increments architectAttempts so the pipeline can enforce a global cap', async () => {
    generateGraphMock.mockResolvedValueOnce(generated);

    const result = await architectNode({
      generationBrief: {
        confirmedTopic: 'X', targetAudience: 'a', scopeBoundaries: 's',
        focusQuestion: 'q', userInstructions: [], courseDescription: '',
      },
      previousMap: null,
      userRevisionInstruction: null,
      sourceAnalysis: null,
      parentConceptKey: null,
      validationResult: null,
      patchAttempts: 0,
      architectAttempts: 1, // second invocation
      sessionId: 's1',
    } as any);

    expect(result.architectAttempts).toBe(2);
  });

  it('errors when neither brief nor revision context is present', async () => {
    const result = await architectNode({
      generationBrief: null,
      previousMap: null,
      userRevisionInstruction: null,
      sourceAnalysis: null,
      parentConceptKey: null,
      validationResult: null,
      patchAttempts: 0,
      sessionId: 's1',
    } as any);

    expect(result.error).toMatch(/No generation brief/);
  });
});
