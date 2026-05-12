import { StateGraph, START, END } from '@langchain/langgraph';
import type { BaseCheckpointSaver } from '@langchain/langgraph-checkpoint';
import { PipelineState } from './state';
import { writeMessage } from '../../_shared/utils/agenticMessages';
import { runRevisionPlanner } from '../agents/revisionPlanner';
import { runUserEditPatcher } from '../agents/userEditPatcher';
import { runInstructionCompliance } from '../agents/instructionCompliance';
import { architectNode } from '../agents/architect';
import { validatorNode } from '../agents/validator';
import { patcherNode } from '../agents/patcher';
import { sourceAnalystNode } from '../agents/sourceAnalyst';
import { capExceededNode } from '../agents/capExceeded';
import { MAX_ARCHITECT_ATTEMPTS, MAX_PATCH_ATTEMPTS } from '../evaluation/thresholds';

async function revisionPlannerNode(state: typeof PipelineState.State): Promise<Partial<typeof PipelineState.State>> {
  if (!state.previousMap || !state.userRevisionInstruction) {
    return { error: 'Revision planner requires previousMap and userRevisionInstruction' };
  }
  await writeMessage(state.sessionId, 'assistant', 'Analyzing your edit request...', 'RevisionPlanner');

  const plan = await runRevisionPlanner({
    currentMap: state.previousMap,
    instruction: state.userRevisionInstruction,
    hasVectorStore: !!state.vectorStoreId,
    isChildMap: !!state.parentConceptKey,
  });

  await writeMessage(
    state.sessionId,
    'assistant',
    plan.strategy === 'patch' ? `Applying your edits (${plan.reason})...` : `Regenerating with your changes (${plan.reason})...`,
    'RevisionPlanner',
  );

  return { revisionPlan: plan, currentAgent: 'RevisionPlanner' };
}

async function userEditPatcherNode(state: typeof PipelineState.State): Promise<Partial<typeof PipelineState.State>> {
  if (!state.previousMap || !state.userRevisionInstruction) {
    return { error: 'User edit patcher requires previousMap and userRevisionInstruction' };
  }
  try {
    const revised = await runUserEditPatcher({
      currentMap: state.previousMap,
      instruction: state.userRevisionInstruction,
      brief: state.generationBrief,
    });
    await writeMessage(state.sessionId, 'assistant', `Edits applied: ${revised.nodes.length} nodes, ${revised.edges.length} edges.`, 'UserEditPatcher');
    return { generatedMap: revised, currentAgent: 'UserEditPatcher' };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: `User edit patcher failed: ${message.substring(0, 200)}` };
  }
}

async function instructionComplianceNode(state: typeof PipelineState.State): Promise<Partial<typeof PipelineState.State>> {
  if (!state.previousMap || !state.generatedMap || !state.userRevisionInstruction) {
    return { error: 'Compliance check requires previousMap, generatedMap, and instruction' };
  }
  const result = await runInstructionCompliance({
    instruction: state.userRevisionInstruction,
    previousMap: state.previousMap,
    revisedMap: state.generatedMap,
  });
  const summary = result.followed
    ? `Confirmed: your request was applied. ${result.notes}`
    : result.missing.length > 0
      ? `Heads up: I may have missed parts of your request — ${result.missing.join('; ')}. ${result.notes}`
      : `Heads up: I'm not fully confident your request was applied. ${result.notes}`;
  await writeMessage(state.sessionId, 'assistant', summary, 'InstructionCompliance');
  return { instructionCompliance: result, currentAgent: 'InstructionCompliance' };
}

export function routeAfterRevisionPlanner(state: typeof PipelineState.State): string {
  const plan = state.revisionPlan;
  if (!plan) return END;
  if (plan.strategy === 'patch') return 'userEditPatcher';
  if (plan.sourceAnalysisNeeded && state.vectorStoreId && !state.sourceAnalysis) return 'sourceAnalyst';
  return 'architect';
}

export function routeAfterRevisionArchitect(_state: typeof PipelineState.State): string {
  return 'validator';
}

export function routeAfterRevisionValidator(state: typeof PipelineState.State): string {
  const verdict = state.validationResult?.verdict;
  if (verdict === 'PASS') return 'complianceCheck';
  if (verdict === 'PATCH' && state.patchAttempts < MAX_PATCH_ATTEMPTS) return 'patcher';
  if (state.architectAttempts >= MAX_ARCHITECT_ATTEMPTS) return 'capExceeded';
  if (
    verdict === 'REJECT_STRUCTURAL'
    || verdict === 'REJECT_QUALITY'
    || (verdict === 'PATCH' && state.patchAttempts >= MAX_PATCH_ATTEMPTS)
  ) {
    return 'architect';
  }
  return 'complianceCheck';
}

function routeAfterCapExceeded(state: typeof PipelineState.State): string {
  if (state.error) return END;
  return 'complianceCheck';
}

function routeAfterPatcher(state: typeof PipelineState.State): string {
  if (state.error) return END;
  return 'validator';
}

export function buildRevisionPipeline(checkpointer: BaseCheckpointSaver) {
  const workflow = new StateGraph(PipelineState)
    .addNode('revisionPlanner', revisionPlannerNode)
    .addNode('userEditPatcher', userEditPatcherNode)
    .addNode('sourceAnalyst', sourceAnalystNode)
    .addNode('architect', architectNode)
    .addNode('validator', validatorNode)
    .addNode('patcher', patcherNode)
    .addNode('capExceeded', capExceededNode)
    .addNode('complianceCheck', instructionComplianceNode)
    .addEdge(START, 'revisionPlanner')
    .addConditionalEdges('revisionPlanner', routeAfterRevisionPlanner, ['userEditPatcher', 'sourceAnalyst', 'architect', END])
    .addEdge('userEditPatcher', 'complianceCheck')
    .addEdge('sourceAnalyst', 'architect')
    .addConditionalEdges('architect', routeAfterRevisionArchitect, ['validator'])
    .addConditionalEdges('validator', routeAfterRevisionValidator, ['patcher', 'architect', 'capExceeded', 'complianceCheck'])
    .addConditionalEdges('patcher', routeAfterPatcher, ['validator', END])
    .addConditionalEdges('capExceeded', routeAfterCapExceeded, ['complianceCheck', END])
    .addEdge('complianceCheck', END);

  return workflow.compile({ checkpointer });
}
