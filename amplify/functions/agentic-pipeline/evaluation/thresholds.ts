/**
 * Centralised thresholds for validator verdict decisions and pipeline-control
 * routing. Kept in one place so future tuning (or environmental overrides)
 * touches a single file instead of being scattered across magic numbers.
 *
 * `prompts/shared.ts` re-exports the coverage threshold for prompt builders so
 * verdict policy and prompt language stay tied to the same value.
 */

/** Tier 3 source-grounding coverage at or above this fraction is acceptable. */
export const MIN_COVERAGE_FOR_PASS = 0.6;

/**
 * Tier 3 contradictions are LLM-judged and non-deterministic — counts of 1–2
 * on a 25-node map judged against multiple PDFs are typically noise rather
 * than real factual errors. Above this count we treat it as signal worth
 * patching.
 */
export const MAX_TOLERATED_CONTRADICTIONS = 2;

/** Maximum Patcher attempts within a single Architect cycle before we bounce
 *  back to the Architect for a fresh regeneration. */
export const MAX_PATCH_ATTEMPTS = 2;

/**
 * Maximum number of full Architect attempts before the pipeline accepts the
 * best-yet PATCH result (or gives up gracefully on REJECT). Prevents
 * unbounded looping when the LLM can't converge on a perfect map. With a
 * patcher run between each, this means up to roughly
 * `MAX_ARCHITECT_ATTEMPTS * (1 + MAX_PATCH_ATTEMPTS)` validator+writer cycles
 * before we accept.
 */
export const MAX_ARCHITECT_ATTEMPTS = 3;
