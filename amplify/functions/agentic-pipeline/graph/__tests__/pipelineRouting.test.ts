import { describe, it, expect } from 'vitest';
import { END } from '@langchain/langgraph';
import { routeAfterValidator } from '../pipeline';
import { MAX_ARCHITECT_ATTEMPTS, MAX_PATCH_ATTEMPTS } from '../../evaluation/thresholds';
import type { ValidationResult } from '../state';

function state(overrides: { verdict?: ValidationResult['verdict']; patchAttempts?: number; architectAttempts?: number } = {}) {
  return {
    validationResult: overrides.verdict ? { verdict: overrides.verdict, tier1: null, tier2: null, tier3: null } : null,
    patchAttempts: overrides.patchAttempts ?? 0,
    architectAttempts: overrides.architectAttempts ?? 1,
  } as any;
}

describe('routeAfterValidator', () => {
  it('PASS → END regardless of attempts', () => {
    expect(routeAfterValidator(state({ verdict: 'PASS', architectAttempts: 1 }))).toBe(END);
    expect(routeAfterValidator(state({ verdict: 'PASS', architectAttempts: MAX_ARCHITECT_ATTEMPTS }))).toBe(END);
  });

  it('PATCH + patches available → patcher', () => {
    expect(routeAfterValidator(state({ verdict: 'PATCH', patchAttempts: 0 }))).toBe('patcher');
    expect(routeAfterValidator(state({ verdict: 'PATCH', patchAttempts: MAX_PATCH_ATTEMPTS - 1 }))).toBe('patcher');
  });

  it('PATCH + patches exhausted + architect budget remaining → architect', () => {
    expect(
      routeAfterValidator(state({ verdict: 'PATCH', patchAttempts: MAX_PATCH_ATTEMPTS, architectAttempts: 1 })),
    ).toBe('architect');
  });

  it('PATCH + patches exhausted + architect cap reached → capExceeded (graceful accept)', () => {
    expect(
      routeAfterValidator(state({
        verdict: 'PATCH',
        patchAttempts: MAX_PATCH_ATTEMPTS,
        architectAttempts: MAX_ARCHITECT_ATTEMPTS,
      })),
    ).toBe('capExceeded');
  });

  it('REJECT_STRUCTURAL + architect budget remaining → architect (skips patcher entirely)', () => {
    expect(
      routeAfterValidator(state({ verdict: 'REJECT_STRUCTURAL', architectAttempts: 1 })),
    ).toBe('architect');
  });

  it('REJECT_STRUCTURAL + architect cap reached → capExceeded (graceful stop)', () => {
    expect(
      routeAfterValidator(state({ verdict: 'REJECT_STRUCTURAL', architectAttempts: MAX_ARCHITECT_ATTEMPTS })),
    ).toBe('capExceeded');
  });

  it('REJECT_QUALITY + cap reached → capExceeded', () => {
    expect(
      routeAfterValidator(state({ verdict: 'REJECT_QUALITY', architectAttempts: MAX_ARCHITECT_ATTEMPTS })),
    ).toBe('capExceeded');
  });
});
