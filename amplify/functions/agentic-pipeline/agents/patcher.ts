import { writeMessage } from '../utils/sessionManager';
import { parseLlmJson } from '../utils/parseJson';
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

  const prompt = buildPatchPrompt(state.generatedMap, state.validationResult, !!state.parentConceptKey);
  const aiService = getAgenticAiService(AgenticModels.patcher);
  const response = await aiService.sendPrompt(prompt);

  let patchedMap: GeneratedMap;
  try {
    const parsed = parseLlmJson(response);
    patchedMap = { nodes: parsed.nodes, edges: parsed.edges };
  } catch {
    return { error: `Patcher failed to parse AI response: ${String(response).substring(0, 200)}` };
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
