import { runTier1Checks } from '../evaluation/tier1';
import { runTier2Evaluation } from '../evaluation/tier2';
import { runTier3Evaluation } from '../evaluation/tier3';
import { writeMessage } from '../../_shared/utils/agenticMessages';
import type { PipelineState, ValidationResult } from '../graph/state';

export async function validatorNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  if (!state.generatedMap || !state.generationBrief) {
    return { error: 'Validator requires both a generated map and a generation brief' };
  }

  const isRevalidation = state.patchAttempts > 0;

  await writeMessage(
    state.sessionId,
    'assistant',
    isRevalidation ? 'Re-validating patched map...' : 'Validating map quality...',
    'Validator',
  );

  // Tier 1: structural checks (skip on re-validation — Patcher preserves structure)
  if (!isRevalidation) {
    const tier1 = runTier1Checks(
      state.generatedMap.nodes,
      state.generatedMap.edges,
      state.generationBrief.confirmedTopic,
      !!state.parentConceptKey,
    );

    if (!tier1.passed) {
      const result: ValidationResult = {
        verdict: 'REJECT_STRUCTURAL',
        tier1,
        tier2: null,
        tier3: null,
      };

      await writeMessage(
        state.sessionId,
        'assistant',
        `Structural validation failed:\n${tier1.failures.join('\n')}`,
        'Validator',
      );

      return { validationResult: result, currentAgent: 'Validator' };
    }

    await writeMessage(state.sessionId, 'assistant', 'Structural checks passed. Running pedagogical evaluation...', 'Validator');
  }

  // Tier 2: pedagogical evaluation
  const tier2 = await runTier2Evaluation(state.generatedMap, state.generationBrief);

  let verdict = tier2.overallVerdict === 'PASS'
    ? 'PASS' as const
    : tier2.overallVerdict === 'REJECT_QUALITY'
      ? 'REJECT_QUALITY' as const
      : 'PATCH' as const;

  // Tier 3: source grounding (conditional — only when source analysis exists)
  let tier3 = null;
  if (state.sourceAnalysis && verdict !== 'REJECT_QUALITY') {
    await writeMessage(state.sessionId, 'assistant', 'Checking source material grounding...', 'Validator');

    tier3 = await runTier3Evaluation(state.generatedMap, state.sourceAnalysis);

    // Contradictions trigger a patch
    if (tier3.contradictions.length > 0 && verdict === 'PASS') {
      verdict = 'PATCH';
    }

    // Low coverage (<60%) triggers a patch
    if (tier3.coverageScore < 0.6 && verdict === 'PASS') {
      verdict = 'PATCH';
    }

    const tier3Summary = [
      `Coverage: ${Math.round(tier3.coverageScore * 100)}% (${tier3.coveredConcepts.length}/${tier3.coveredConcepts.length + tier3.missingConcepts.length} concepts)`,
      tier3.contradictions.length > 0 ? `Contradictions: ${tier3.contradictions.length}` : null,
      tier3.ungroundedConcepts.length > 0 ? `Ungrounded nodes: ${tier3.ungroundedConcepts.length}` : null,
      tier3.missingConcepts.length > 0 ? `Missing: ${tier3.missingConcepts.join(', ')}` : null,
    ].filter(Boolean).join('\n');

    await writeMessage(state.sessionId, 'assistant', `Source grounding:\n${tier3Summary}`, 'Validator');
  }

  const result: ValidationResult = {
    verdict,
    // On revalidation we deliberately skipped Tier 1 (Patcher preserves structure).
    // On a fresh validation, Tier 1 ran and passed — otherwise we'd have returned early
    // with REJECT_STRUCTURAL above. Reconstruct the passed-record only in that case.
    tier1: isRevalidation ? null : { passed: true, failures: [] },
    tier2,
    tier3,
  };

  const scoreSummary = Object.entries(tier2.scores)
    .map(([dim, s]) => `${dim}: ${s.score}/3`)
    .join(', ');

  const patchContext = isRevalidation ? ` (after patch ${state.patchAttempts})` : '';
  await writeMessage(
    state.sessionId,
    'assistant',
    `Validation${patchContext} — verdict: ${verdict}\nScores: ${scoreSummary}`,
    'Validator',
  );

  return { validationResult: result, currentAgent: 'Validator' };
}
