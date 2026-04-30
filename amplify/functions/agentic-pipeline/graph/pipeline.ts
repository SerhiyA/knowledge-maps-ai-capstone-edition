import { StateGraph, START, END } from '@langchain/langgraph';
import type { BaseCheckpointSaver } from '@langchain/langgraph-checkpoint';
import { PipelineState } from './state';
import { intentRefinerNode } from '../agents/intentRefiner';
import { waitForInputNode } from '../agents/waitForInput';
import { architectNode } from '../agents/architect';
import { validatorNode } from '../agents/validator';
import { patcherNode } from '../agents/patcher';
import { sourceAnalystNode } from '../agents/sourceAnalyst';

function routeAfterIntentRefiner(state: typeof PipelineState.State): string {
  if (state.error) return END;
  if (state.pendingQuestion) return 'waitForInput';
  if (!state.generationBrief) return 'intentRefiner';
  if ((state.assetPaths.length > 0 || state.vectorStoreId) && !state.sourceAnalysis) return 'sourceAnalyst';
  return 'architect';
}

function routeAfterWaitForInput(state: typeof PipelineState.State): string {
  return 'intentRefiner';
}

function routeAfterValidator(state: typeof PipelineState.State): string {
  const verdict = state.validationResult?.verdict;

  // PASS → done
  if (verdict === 'PASS') return END;

  // PATCH → try patching (max 2 attempts)
  if (verdict === 'PATCH' && state.patchAttempts < 2) return 'patcher';

  // REJECT_STRUCTURAL, REJECT_QUALITY, or exhausted patch attempts → full regeneration via Architect
  if (verdict === 'REJECT_STRUCTURAL' || verdict === 'REJECT_QUALITY' || (verdict === 'PATCH' && state.patchAttempts >= 2)) {
    return 'architect';
  }

  return END;
}

function routeAfterPatcher(state: typeof PipelineState.State): string {
  if (state.error) return END;
  // After patching, re-validate (Tier 2 only — Tier 1 preserved by design)
  return 'validator';
}

export function buildPipeline(checkpointer: BaseCheckpointSaver) {
  const workflow = new StateGraph(PipelineState)
    .addNode('intentRefiner', intentRefinerNode)
    .addNode('waitForInput', waitForInputNode)
    .addNode('sourceAnalyst', sourceAnalystNode)
    .addNode('architect', architectNode)
    .addNode('validator', validatorNode)
    .addNode('patcher', patcherNode)
    .addEdge(START, 'intentRefiner')
    .addConditionalEdges('intentRefiner', routeAfterIntentRefiner, ['waitForInput', 'intentRefiner', 'sourceAnalyst', 'architect', END])
    .addConditionalEdges('waitForInput', routeAfterWaitForInput, ['intentRefiner'])
    .addEdge('sourceAnalyst', 'architect')
    .addEdge('architect', 'validator')
    .addConditionalEdges('validator', routeAfterValidator, ['patcher', 'architect', END])
    .addConditionalEdges('patcher', routeAfterPatcher, ['validator', END]);

  return workflow.compile({ checkpointer });
}
