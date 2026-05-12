import { StateGraph, START, END } from '@langchain/langgraph';
import type { BaseCheckpointSaver } from '@langchain/langgraph-checkpoint';
import { PipelineState } from './state';
import { intentRefinerNode } from '../agents/intentRefiner';
import { waitForInputNode } from '../agents/waitForInput';
import { architectNode } from '../agents/architect';
import { validatorNode } from '../agents/validator';
import { patcherNode } from '../agents/patcher';
import { sourceAnalystNode } from '../agents/sourceAnalyst';
import { capExceededNode } from '../agents/capExceeded';
import { MAX_ARCHITECT_ATTEMPTS, MAX_PATCH_ATTEMPTS } from '../evaluation/thresholds';

function routeAfterIntentRefiner(state: typeof PipelineState.State): string {
  if (state.error) return END;
  if (state.pendingQuestion) return 'waitForInput';
  if (!state.generationBrief) return 'intentRefiner';
  if ((state.assetPaths.length > 0 || state.vectorStoreId) && !state.sourceAnalysis) return 'sourceAnalyst';
  return 'architect';
}

function routeAfterWaitForInput(_state: typeof PipelineState.State): string {
  return 'intentRefiner';
}

/**
 * Routing after the Validator. Exported for unit testing.
 *
 * Priorities, in order:
 * 1. PASS → END.
 * 2. PATCH with attempts remaining → Patcher.
 * 3. Architect cap reached → graceful exit (`capExceeded`). Applies to ANY
 *    non-PASS verdict — accepts the last patched map on PATCH, surfaces an
 *    error on REJECT_*.
 * 4. Otherwise (cap not reached) → Architect.
 */
export function routeAfterValidator(state: typeof PipelineState.State): string {
  const verdict = state.validationResult?.verdict;

  if (verdict === 'PASS') return END;

  if (verdict === 'PATCH' && state.patchAttempts < MAX_PATCH_ATTEMPTS) return 'patcher';

  if (state.architectAttempts >= MAX_ARCHITECT_ATTEMPTS) return 'capExceeded';

  if (
    verdict === 'REJECT_STRUCTURAL'
    || verdict === 'REJECT_QUALITY'
    || (verdict === 'PATCH' && state.patchAttempts >= MAX_PATCH_ATTEMPTS)
  ) {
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
    .addNode('capExceeded', capExceededNode)
    .addEdge(START, 'intentRefiner')
    .addConditionalEdges('intentRefiner', routeAfterIntentRefiner, ['waitForInput', 'intentRefiner', 'sourceAnalyst', 'architect', END])
    .addConditionalEdges('waitForInput', routeAfterWaitForInput, ['intentRefiner'])
    .addEdge('sourceAnalyst', 'architect')
    .addConditionalEdges('validator', routeAfterValidator, ['patcher', 'architect', 'capExceeded', END])
    .addConditionalEdges('patcher', routeAfterPatcher, ['validator', END])
    .addEdge('architect', 'validator')
    .addEdge('capExceeded', END);

  return workflow.compile({ checkpointer });
}
