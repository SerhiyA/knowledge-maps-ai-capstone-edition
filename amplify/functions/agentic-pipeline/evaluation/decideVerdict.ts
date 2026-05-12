import type { Tier3Result } from '../graph/state';
import { MAX_TOLERATED_CONTRADICTIONS, MIN_COVERAGE_FOR_PASS } from './thresholds';

/**
 * Pure verdict-decision function. Tier 3 can only DOWNGRADE a Tier 2 PASS to
 * PATCH; it never upgrades a non-PASS verdict. Two reasons to escalate:
 *
 * - Source-grounding coverage below the acceptance threshold (real coverage
 *   gap — see {@link MIN_COVERAGE_FOR_PASS}).
 * - Contradiction count above the tolerated noise floor (see
 *   {@link MAX_TOLERATED_CONTRADICTIONS}).
 *
 * Anything else keeps the input verdict unchanged.
 */
export function applyTier3ToVerdict(
  baseVerdict: 'PASS' | 'PATCH' | 'REJECT_QUALITY',
  tier3: Tier3Result,
): 'PASS' | 'PATCH' | 'REJECT_QUALITY' {
  if (baseVerdict !== 'PASS') return baseVerdict;
  if (tier3.coverageScore < MIN_COVERAGE_FOR_PASS) return 'PATCH';
  if (tier3.contradictions.length > MAX_TOLERATED_CONTRADICTIONS) return 'PATCH';
  return 'PASS';
}
