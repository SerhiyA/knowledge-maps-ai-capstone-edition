import { writeMessage } from '../../_shared/utils/agenticMessages';
import { buildPatchPrompt } from '../prompts/patcherPrompt';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import type { PipelineState, GeneratedMap } from '../graph/state';

export async function patcherNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  if (!state.generatedMap || !state.validationResult) {
    return { error: 'Patcher requires both a generated map and validation result' };
  }

  const attempt = state.patchAttempts + 1;
  await writeMessage(
    state.sessionId,
    'assistant',
    `Patching map (attempt ${attempt}/2)...`,
    'Patcher',
  );

  const prompt = buildPatchPrompt(state.generatedMap, state.validationResult, {
    isChildMap: !!state.parentConceptKey,
    sourceAnalysis: state.sourceAnalysis,
  });
  const aiService = getAgenticAiService(AgenticModels.patcher);

  let patchedMap: GeneratedMap;
  try {
    const graph = await aiService.generateGraph(prompt);
    patchedMap = { nodes: graph.nodes, edges: graph.edges };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: `Patcher failed to generate graph: ${message.substring(0, 200)}` };
  }

  await writeMessage(
    state.sessionId,
    'assistant',
    `Patch applied: ${patchedMap.nodes.length} nodes, ${patchedMap.edges.length} edges. Re-validating...`,
    'Patcher',
  );

  return {
    generatedMap: patchedMap,
    patchAttempts: attempt,
    validationResult: null, // Clear so validator runs fresh
    currentAgent: 'Patcher',
  };
}
