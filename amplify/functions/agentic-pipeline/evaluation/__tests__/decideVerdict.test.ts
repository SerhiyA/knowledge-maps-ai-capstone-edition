import { describe, it, expect } from 'vitest';
import { applyTier3ToVerdict } from '../decideVerdict';
import type { Tier3Result } from '../../graph/state';

function tier3(overrides: Partial<Tier3Result> = {}): Tier3Result {
  return {
    coverageScore: 0.8,
    coveredConcepts: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    missingConcepts: ['X', 'Y'],
    contradictions: [],
    ungroundedConcepts: [],
    ...overrides,
  };
}

describe('applyTier3ToVerdict', () => {
  it('keeps PASS verdict when coverage is at threshold and contradictions are within tolerance', () => {
    expect(applyTier3ToVerdict('PASS', tier3({ coverageScore: 0.6, contradictions: ['c1'] }))).toBe('PASS');
    expect(applyTier3ToVerdict('PASS', tier3({ coverageScore: 0.6, contradictions: ['c1', 'c2'] }))).toBe('PASS');
  });

  it('escalates PASS → PATCH when coverage falls below 60%', () => {
    expect(applyTier3ToVerdict('PASS', tier3({ coverageScore: 0.59 }))).toBe('PATCH');
  });

  it('escalates PASS → PATCH only when contradictions exceed the tolerance (>2), not on every non-zero count', () => {
    // 1 or 2 contradictions is noise on an LLM-judged 25-node map — keep PASS.
    expect(applyTier3ToVerdict('PASS', tier3({ contradictions: ['c1'] }))).toBe('PASS');
    expect(applyTier3ToVerdict('PASS', tier3({ contradictions: ['c1', 'c2'] }))).toBe('PASS');
    // 3+ is signal — escalate.
    expect(applyTier3ToVerdict('PASS', tier3({ contradictions: ['c1', 'c2', 'c3'] }))).toBe('PATCH');
  });

  it('never upgrades a non-PASS verdict — PATCH stays PATCH even if tier 3 looks great', () => {
    expect(applyTier3ToVerdict('PATCH', tier3({ coverageScore: 0.9, contradictions: [] }))).toBe('PATCH');
  });
});
