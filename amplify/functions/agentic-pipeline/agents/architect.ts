import { writeMessage } from '../../_shared/utils/agenticMessages';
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

  let generatedMap: GeneratedMap;
  try {
    const graph = await aiService.generateGraph(prompt);
    generatedMap = { nodes: graph.nodes, edges: graph.edges };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: `Architect failed to generate graph: ${message.substring(0, 200)}` };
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
