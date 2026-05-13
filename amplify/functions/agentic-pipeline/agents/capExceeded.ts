import { writeMessage } from '../../_shared/utils/agenticMessages';
import { MAX_ARCHITECT_ATTEMPTS } from '../evaluation/thresholds';
import type { PipelineState } from '../graph/state';
import { buildPolishNotes } from './buildPolishNotes';

/**
 * Graceful-exit node fired when the global Architect attempt cap is reached.
 *
 * We always finalize as COMPLETED with the last generated map so the user can
 * see and decide what to do — saving a flawed map is a valid choice when the
 * alternative is regenerating from scratch. The validation badge (PASS / PATCH
 * / REJECT_*) carries the quality signal; the chat message carries the
 * narrative.
 *
 * - PATCH: usable map, low-key "ready" framing.
 * - REJECT_*: best-effort framing — tell the user it didn't converge but the
 *   map is still there to save or discard. We do NOT set `error`; that would
 *   make `finalizeSession` write `status=ERROR` and skip persisting
 *   `resultMapJson` / `resultValidationJson`, which strips the user's ability
 *   to save the map at all.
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
    `Stopped after ${MAX_ARCHITECT_ATTEMPTS} attempts: the latest map did not converge (verdict: ${verdict ?? 'unknown'}). Showing the best-effort result — you can save it as-is, refine it with a follow-up message, or start over.`,
    'Pipeline',
  );
  return { currentAgent: 'Pipeline' };
}
