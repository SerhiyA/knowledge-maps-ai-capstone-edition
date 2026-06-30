import { describe, it, expect } from 'vitest';
import { buildGenerationReport, buildRevisionReport } from '../metricsReport';

describe('metricsReport ragMode', () => {
  it('includes ragMode in the generation report', () => {
    const report = buildGenerationReport({
      sessionId: 'session-1',
      ragMode: 'GRAPH',
      nodeCount: 5,
      edgeCount: 4,
      patchAttempts: 0,
      architectAttempts: 1,
      validationVerdict: 'PASS',
      vectorStoreId: null,
    });
    expect(report.ragMode).toBe('GRAPH');
    expect(report.type).toBe('generation');
  });

  it('includes ragMode in the revision report', () => {
    const report = buildRevisionReport({
      sessionId: 'session-2',
      ragMode: 'VECTOR',
      nodeCount: 3,
      edgeCount: 2,
      instructionFollowed: true,
      vectorStoreId: 'vs-abc',
    });
    expect(report.ragMode).toBe('VECTOR');
    expect(report.type).toBe('revision');
  });

  it('defaults to the ragMode passed — GRAPH propagates', () => {
    const report = buildGenerationReport({
      sessionId: 's',
      ragMode: 'GRAPH',
      nodeCount: 0,
      edgeCount: 0,
      patchAttempts: 0,
      architectAttempts: 0,
      validationVerdict: null,
      vectorStoreId: null,
    } as any);
    expect(report.ragMode).toBe('GRAPH');
  });
});
