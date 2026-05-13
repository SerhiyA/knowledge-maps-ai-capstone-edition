import { describe, it, expect } from 'vitest';
import { buildPolishNotes } from '../buildPolishNotes';
import type { Tier3Result, ValidationResult } from '../../graph/state';

function v(overrides: Partial<ValidationResult> = {}): ValidationResult {
  return {
    verdict: 'PATCH',
    tier1: { passed: true, failures: [] },
    tier2: {
      scores: {
        propositionQuality: { score: 3, reasoning: 'ok' },
        linkingWordSpecificity: { score: 3, reasoning: 'ok' },
        hierarchicalCoherence: { score: 3, reasoning: 'ok' },
        conceptGranularityConsistency: { score: 3, reasoning: 'ok' },
        vocabularyCalibration: { score: 3, reasoning: 'ok' },
        domainCoverage: { score: 3, reasoning: 'ok' },
        promptAlignment: { score: 3, reasoning: 'ok' },
        nodeDescriptionQuality: { score: 3, reasoning: 'ok' },
      },
      overallVerdict: 'PASS',
      failedDimensions: [],
    },
    tier3: tier3(),
    ...overrides,
  };
}

function tier3(overrides: Partial<Tier3Result> = {}): Tier3Result {
  return {
    coverageScore: 0.8,
    coveredConcepts: ['A', 'B'],
    missingConcepts: [],
    contradictions: [],
    ungroundedConcepts: [],
    ...overrides,
  };
}

describe('buildPolishNotes', () => {
  it('returns null when nothing is worth flagging (clean tier 2 + clean tier 3)', () => {
    expect(buildPolishNotes(v())).toBeNull();
  });

  it('surfaces tier 3 contradictions verbatim with a "verify against your sources" framing', () => {
    const out = buildPolishNotes(
      v({ tier3: tier3({ contradictions: ['Node "Event Sourcing" says writes are append-only but the source allows deltas.'] }) }),
    );
    expect(out).not.toBeNull();
    expect(out!).toMatch(/factual|verify/i);
    expect(out!).toContain('Node "Event Sourcing" says writes are append-only but the source allows deltas.');
  });

  it('surfaces ungrounded nodes as a list and frames them as "may be invented or may be useful — your call"', () => {
    const out = buildPolishNotes(
      v({ tier3: tier3({ ungroundedConcepts: ['Architecture Quantum', 'Pattern Selection Criteria'] }) }),
    );
    expect(out!).toMatch(/not.*(grounded|in your sources)/i);
    expect(out!).toContain('Architecture Quantum');
    expect(out!).toContain('Pattern Selection Criteria');
  });

  it('surfaces missing source concepts under a "not yet covered" heading', () => {
    const out = buildPolishNotes(
      v({ tier3: tier3({ missingConcepts: ['Shared libraries vs sidecars', 'BASE transactions'] }) }),
    );
    expect(out!).toMatch(/not yet covered|missing/i);
    expect(out!).toContain('Shared libraries vs sidecars');
    expect(out!).toContain('BASE transactions');
  });

  it('only includes tier 2 dimensions that scored below 3/3 (perfect dims are not noise)', () => {
    const out = buildPolishNotes(
      v({
        tier2: {
          overallVerdict: 'PATCH',
          failedDimensions: ['hierarchicalCoherence'],
          scores: {
            propositionQuality: { score: 3, reasoning: 'fine' },
            linkingWordSpecificity: { score: 3, reasoning: 'fine' },
            hierarchicalCoherence: { score: 2, reasoning: 'some sub-trees mix abstraction levels' },
            conceptGranularityConsistency: { score: 3, reasoning: 'fine' },
            vocabularyCalibration: { score: 3, reasoning: 'fine' },
            domainCoverage: { score: 3, reasoning: 'fine' },
            promptAlignment: { score: 3, reasoning: 'fine' },
            nodeDescriptionQuality: { score: 3, reasoning: 'fine' },
          },
        },
      }),
    );
    expect(out!).toContain('hierarchicalCoherence');
    expect(out!).toContain('some sub-trees mix abstraction levels');
    // Perfect dims should not appear by name.
    expect(out!).not.toContain('propositionQuality');
    expect(out!).not.toContain('vocabularyCalibration');
  });

  it('ends with a clear "ask me to fix any of these" call-to-action so the user knows the chat is the next step', () => {
    const out = buildPolishNotes(
      v({ tier3: tier3({ missingConcepts: ['Foo'] }) }),
    );
    expect(out!).toMatch(/ask me|tell me|reply/i);
    expect(out!).toMatch(/use the map as-is|keep the map|leave as is/i);
  });

  it('handles null tier2/tier3 gracefully (e.g. when only tier 1 ran)', () => {
    const out = buildPolishNotes({
      verdict: 'PATCH',
      tier1: { passed: true, failures: [] },
      tier2: null,
      tier3: null,
    });
    expect(out).toBeNull();
  });
});
