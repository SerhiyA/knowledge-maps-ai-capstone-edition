import { writeMessage } from '../../_shared/utils/agenticMessages';
import { buildArchitectPrompt } from '../prompts/architectPrompt';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import type { PipelineState, GeneratedMap, GenerationBrief } from '../graph/state';

function buildSyntheticBriefFromRevision(state: typeof PipelineState.State): GenerationBrief {
  // Used only on the revision-regenerate path when the original brief isn't carried in state.
  // The architect prompt needs SOME brief context; synthesising from the previous map's
  // root label + user instruction is enough for Phase 1.
  const rootNode = state.previousMap?.nodes.find(
    (n) => !state.previousMap!.edges.some((e) => e.to === n.id),
  );
  const topic = rootNode?.label ?? 'concept map';
  return {
    confirmedTopic: topic,
    targetAudience: 'general audience',
    scopeBoundaries: 'Revise the existing map per the user instruction',
    focusQuestion: `What revision does the user want to "${topic}"?`,
    userInstructions: state.userRevisionInstruction ? [state.userRevisionInstruction] : [],
    courseDescription: '',
  };
}

export async function architectNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  const isRevisionRegeneration = !!(state.previousMap && state.userRevisionInstruction);
  const brief = state.generationBrief ?? (isRevisionRegeneration ? buildSyntheticBriefFromRevision(state) : null);

  if (!brief) {
    return { error: 'No generation brief available — Intent Refiner may have failed' };
  }

  const isRegeneration = state.patchAttempts > 0;

  await writeMessage(
    state.sessionId,
    'assistant',
    isRegeneration
      ? 'Regenerating map with feedback from previous attempt...'
      : isRevisionRegeneration
        ? 'Regenerating map with your revision instruction...'
        : 'Generating concept map...',
    'Architect',
  );

  const prompt = buildArchitectPrompt({
    brief,
    sourceAnalysis: state.sourceAnalysis,
    parentConceptKey: state.parentConceptKey,
    validationResult: isRegeneration ? state.validationResult : null,
    previousMap: isRevisionRegeneration ? state.previousMap : null,
    userRevisionInstruction: isRevisionRegeneration ? state.userRevisionInstruction : null,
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
    patchAttempts: 0,
    validationResult: null,
    currentAgent: 'Architect',
  };
}
