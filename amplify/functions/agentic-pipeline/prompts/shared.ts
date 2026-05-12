import type { SourceAnalysis, Tier3Result, ValidationResult } from '../graph/state';
import { MIN_COVERAGE_FOR_PASS } from '../evaluation/thresholds';

/** Re-export under the prompt-builder's local alias for backwards-compatible
 *  consumers. New code should import directly from `evaluation/thresholds`. */
export const COVERAGE_ACCEPTANCE_THRESHOLD = MIN_COVERAGE_FOR_PASS;

export function formatArchitectSourceContext(sourceAnalysis: SourceAnalysis): string {
  const conceptsList = sourceAnalysis.keyConcepts
    .map((c) => `- ${c.concept}: ${c.atomicFacts[0] || ''}`)
    .join('\n');

  return `SOURCE MATERIAL CONTEXT:
The following key concepts were extracted from uploaded source files. Use them as guidance for what to cover, but keep each node focused on a SINGLE concept. Do not try to fit every extracted concept into the map — select the most important ones for an overview.

Suggested sub-topics: ${sourceAnalysis.suggestedStructure.join(', ')}

Key concepts from sources:
${conceptsList}`;
}

export function formatRegenerationFeedback(validation: ValidationResult): string {
  const feedbackParts: string[] = [];

  if (validation.tier1 && !validation.tier1.passed) {
    feedbackParts.push('STRUCTURAL ISSUES (must fix):\n' +
      validation.tier1.failures.map((f) => `- ${f}`).join('\n'));
  }

  if (validation.tier2?.failedDimensions?.length) {
    const qualityFailures = validation.tier2.failedDimensions
      .map((dim) => {
        const score = (validation.tier2!.scores as any)[dim];
        return `- ${dim}: ${score?.reasoning}`;
      })
      .join('\n');
    feedbackParts.push('QUALITY ISSUES:\n' + qualityFailures);
  }

  const tier3Block = formatTier3Feedback(validation.tier3);
  if (tier3Block) feedbackParts.push(tier3Block);

  if (feedbackParts.length === 0) return '';

  return `IMPORTANT: A previous version of this map failed validation. Avoid these specific issues:
${feedbackParts.join('\n\n')}`;
}

/**
 * Render Tier 3 (source-grounding) feedback for inclusion in the architect or patcher
 * prompt. Two distinct blocks, both deliberately permissive:
 *
 * - **Missing-concepts** — surfaced only when coverage is below 60%, framed as
 *   *candidates*, not requirements. The acceptance bar is "coverage ≥ 60%", not
 *   "include every missing concept". We tell the model how many it needs to add to
 *   clear the threshold and explicitly leave the choice (and the rest) up to it.
 * - **Contradictions** — always surfaced when present and flagged as must-fix,
 *   because these are factual errors against the source material rather than
 *   creative coverage gaps.
 *
 * Returns `''` when neither applies, so callers can compose freely.
 */
export function formatTier3Feedback(tier3: Tier3Result | null | undefined): string {
  if (!tier3) return '';

  const blocks: string[] = [];

  const totalConcepts = tier3.coveredConcepts.length + tier3.missingConcepts.length;
  const coveragePct = Math.round(tier3.coverageScore * 100);
  const thresholdPct = Math.round(COVERAGE_ACCEPTANCE_THRESHOLD * 100);

  const isBelowThreshold =
    tier3.coverageScore < COVERAGE_ACCEPTANCE_THRESHOLD && tier3.missingConcepts.length > 0;

  if (isBelowThreshold) {
    // How many concepts must be added to cross the threshold. Ceiling because partial
    // concepts don't exist — we round up so the suggested number actually clears the bar.
    const conceptsNeeded = Math.max(
      1,
      Math.ceil(COVERAGE_ACCEPTANCE_THRESHOLD * totalConcepts) - tier3.coveredConcepts.length,
    );

    blocks.push(
      `SOURCE GROUNDING — OPPORTUNITY
Current source-grounding coverage: ${coveragePct}% (${tier3.coveredConcepts.length}/${totalConcepts} concepts from the uploaded files).
The acceptance threshold is ${thresholdPct}%. You only need to lift coverage by ~${conceptsNeeded} concept(s) — you do NOT need to add all of them. Pick the ones that fit naturally into the map's structure and audience level. Leave the rest out if they don't integrate cleanly.

Candidate concepts not currently in the map:
${tier3.missingConcepts.map((c) => `- ${c}`).join('\n')}`,
    );
  }

  if (tier3.contradictions.length > 0) {
    blocks.push(
      `SOURCE GROUNDING — CONTRADICTIONS (must fix — these are factual errors, not coverage gaps):
${tier3.contradictions.map((c) => `- ${c}`).join('\n')}`,
    );
  }

  return blocks.join('\n\n');
}

