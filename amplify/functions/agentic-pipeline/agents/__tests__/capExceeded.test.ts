import { describe, it, expect, vi } from 'vitest';

const writeMessageMock = vi.fn(
  async (_sessionId: string, _role: string, _content: string, _agent?: string) => {},
);
vi.mock('../../../_shared/utils/agenticMessages', () => ({
  writeMessage: (sessionId: string, role: string, content: string, agent?: string) =>
    writeMessageMock(sessionId, role, content, agent),
}));

import { capExceededNode } from '../capExceeded';

describe('capExceededNode', () => {
  it('on PATCH with no extra findings: writes a short ready message and does NOT set error', async () => {
    writeMessageMock.mockClear();
    const result = await capExceededNode({
      sessionId: 'sess-1',
      validationResult: { verdict: 'PATCH', tier1: null, tier2: null, tier3: null },
    } as any);

    expect(result.error).toBeFalsy();
    expect(writeMessageMock).toHaveBeenCalledTimes(1);
    const [sessionId, role, content, agent] = writeMessageMock.mock.calls[0];
    expect(sessionId).toBe('sess-1');
    expect(role).toBe('assistant');
    expect(content).toMatch(/ready/i);
    expect(agent).toBe('Pipeline');
  });

  it('on PATCH with findings: appends polish notes (contradictions, ungrounded, missing, weak dims)', async () => {
    writeMessageMock.mockClear();
    const result = await capExceededNode({
      sessionId: 'sess-1',
      validationResult: {
        verdict: 'PATCH',
        tier1: { passed: true, failures: [] },
        tier2: {
          overallVerdict: 'PATCH',
          failedDimensions: ['hierarchicalCoherence'],
          scores: {
            propositionQuality: { score: 3, reasoning: 'ok' },
            linkingWordSpecificity: { score: 3, reasoning: 'ok' },
            hierarchicalCoherence: { score: 2, reasoning: 'some sub-trees mix abstraction levels' },
            conceptGranularityConsistency: { score: 3, reasoning: 'ok' },
            vocabularyCalibration: { score: 3, reasoning: 'ok' },
            domainCoverage: { score: 3, reasoning: 'ok' },
            promptAlignment: { score: 3, reasoning: 'ok' },
            nodeDescriptionQuality: { score: 3, reasoning: 'ok' },
          },
        },
        tier3: {
          coverageScore: 0.7,
          coveredConcepts: [],
          missingConcepts: ['BASE transactions'],
          contradictions: ['Node X contradicts the source on point Y.'],
          ungroundedConcepts: ['Architecture Quantum'],
        },
      },
    } as any);

    expect(result.error).toBeFalsy();
    const content = writeMessageMock.mock.calls[0][2];
    // Intro confirming the map is usable.
    expect(content).toMatch(/ready/i);
    // Each section's actual content surfaces.
    expect(content).toContain('Node X contradicts the source on point Y.');
    expect(content).toContain('Architecture Quantum');
    expect(content).toContain('BASE transactions');
    expect(content).toContain('hierarchicalCoherence');
    expect(content).toContain('some sub-trees mix abstraction levels');
    // Call-to-action so user knows to use the chat to fix things.
    expect(content).toMatch(/ask me/i);
  });

  it('on REJECT_STRUCTURAL: writes a warning but does NOT set error — user gets the best-effort map to save or discard', async () => {
    writeMessageMock.mockClear();
    const result = await capExceededNode({
      sessionId: 'sess-2',
      validationResult: { verdict: 'REJECT_STRUCTURAL', tier1: null, tier2: null, tier3: null },
    } as any);

    expect(result.error).toBeFalsy();
    expect(writeMessageMock).toHaveBeenCalledTimes(1);
    // Warning text still makes the failure visible to the user.
    expect(writeMessageMock.mock.calls[0][2]).toMatch(/did not converge|stopped|best[- ]?effort|REJECT_STRUCTURAL/i);
  });

  it('on REJECT_QUALITY: same best-effort treatment as REJECT_STRUCTURAL', async () => {
    writeMessageMock.mockClear();
    const result = await capExceededNode({
      sessionId: 'sess-3',
      validationResult: { verdict: 'REJECT_QUALITY', tier1: null, tier2: null, tier3: null },
    } as any);

    expect(result.error).toBeFalsy();
    expect(writeMessageMock.mock.calls[0][2]).toMatch(/REJECT_QUALITY|best[- ]?effort|did not converge|stopped/i);
  });
});
