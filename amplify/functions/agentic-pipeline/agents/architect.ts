import { writeMessage } from '../utils/sessionManager';
import { parseLlmJson } from '../utils/parseJson';
import { buildArchitectPrompt } from '../prompts/architectPrompt';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import type { PipelineState, GeneratedMap } from '../graph/state';

export async function architectNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  if (!state.generationBrief) {
    return { error: 'No generation brief available — Intent Refiner may have failed' };
  }

  const isRegeneration = state.patchAttempts > 0;

  await writeMessage(
    state.sessionId,
    'assistant',
    isRegeneration ? 'Regenerating map with feedback from previous attempt...' : 'Generating concept map...',
    'Architect',
  );

  const prompt = buildArchitectPrompt({
    brief: state.generationBrief,
    sourceAnalysis: state.sourceAnalysis,
    parentConceptKey: state.parentConceptKey,
    validationResult: isRegeneration ? state.validationResult : null,
  });

  const aiService = getAgenticAiService(AgenticModels.architect);
  const response = await aiService.sendPrompt(prompt);

  let generatedMap: GeneratedMap;
  
  try {
    const parsed = parseLlmJson(response);
    generatedMap = { nodes: parsed.nodes, edges: parsed.edges };
  } catch {
    return { error: `Architect failed to parse AI response: ${String(response).substring(0, 200)}` };
  }

  await writeMessage(
    state.sessionId,
    'assistant',
    `Map generated: ${generatedMap.nodes.length} nodes, ${generatedMap.edges.length} edges`,
    'Architect',
  );

  return {
    generatedMap,
    patchAttempts: 0, // Reset patch counter on fresh generation
    validationResult: null,
    currentAgent: 'Architect',
  };
}
