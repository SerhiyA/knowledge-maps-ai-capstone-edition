import { writeMessage } from '../../_shared/utils/agenticMessages';
import { MAX_ARCHITECT_ATTEMPTS } from '../evaluation/thresholds';
import type { PipelineState } from '../graph/state';
import { buildPolishNotes } from './buildPolishNotes';

/**
 * Graceful-exit node fired when the global Architect attempt cap is reached.
 *
 * - On `PATCH` (the common case once Layer A is in): the current map is
 *   usable, so we accept it. We tell the user we're stopping at the cap and
 *   do NOT set `error` — the session will finalize with the last patched map.
 * - On `REJECT_*`: the last Architect output failed structural or quality
 *   checks, so we have nothing usable to return. We surface an error so
 *   `finalizeSession` propagates a clear failure rather than the pipeline
 *   silently returning a broken map.
 */
export async function capExceededNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  const verdict = state.validationResult?.verdict;

  if (verdict === 'PATCH') {
    const polishNotes = state.validationResult ? buildPolishNotes(state.validationResult) : null;
    const intro = `I've completed ${MAX_ARCHITECT_ATTEMPTS} rounds of refinement. Your map is ready to use.`;
    const message = polishNotes ? `${intro}\n\n${polishNotes}` : intro;
    await writeMessage(state.sessionId, 'assistant', message, 'Pipeline');
    return { currentAgent: 'Pipeline' };
  }

  await writeMessage(
    state.sessionId,
    'assistant',
    `Stopped after ${MAX_ARCHITECT_ATTEMPTS} attempts: the latest map failed validation (${verdict ?? 'unknown'}) and could not be repaired. Try narrowing the topic scope or using different source material.`,
    'Pipeline',
  );
  return {
    currentAgent: 'Pipeline',
    error: `Pipeline did not converge within ${MAX_ARCHITECT_ATTEMPTS} attempts (last verdict: ${verdict ?? 'unknown'})`,
  };
}
