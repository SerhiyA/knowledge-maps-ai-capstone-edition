import { describe, it, expect } from 'vitest';
import {
  routeAfterRevisionPlanner,
  routeAfterRevisionArchitect,
  routeAfterRevisionValidator,
  buildRevisionPipeline,
} from '.././revisionPipeline';
import { END } from '@langchain/langgraph';
import { MAX_ARCHITECT_ATTEMPTS, MAX_PATCH_ATTEMPTS } from '../../evaluation/thresholds';

describe('routeAfterRevisionPlanner', () => {
  it('routes to userEditPatcher on patch strategy', () => {
    expect(routeAfterRevisionPlanner({ revisionPlan: { strategy: 'patch', sourceAnalysisNeeded: false, reason: '' } } as any)).toBe('userEditPatcher');
  });

  it('routes to sourceAnalyst on regenerate when source analysis needed and vector store present', () => {
    expect(routeAfterRevisionPlanner({
      revisionPlan: { strategy: 'regenerate', sourceAnalysisNeeded: true, reason: '' },
      vectorStoreId: 'vs_123',
      sourceAnalysis: null,
    } as any)).toBe('sourceAnalyst');
  });

  it('routes to architect on regenerate when no source analysis is needed', () => {
    expect(routeAfterRevisionPlanner({
      revisionPlan: { strategy: 'regenerate', sourceAnalysisNeeded: false, reason: '' },
    } as any)).toBe('architect');
  });

  it('routes to architect on regenerate when source analysis already exists', () => {
    expect(routeAfterRevisionPlanner({
      revisionPlan: { strategy: 'regenerate', sourceAnalysisNeeded: true, reason: '' },
      sourceAnalysis: { keyConcepts: [], suggestedStructure: [] },
    } as any)).toBe('architect');
  });

  it('routes to END when no plan exists (defensive)', () => {
    expect(routeAfterRevisionPlanner({} as any)).toBe(END);
  });
});

describe('routeAfterRevisionArchitect', () => {
  it('routes to validator', () => {
    expect(routeAfterRevisionArchitect({} as any)).toBe('validator');
  });
});

describe('routeAfterRevisionValidator', () => {
  it('routes exhausted PATCH at the architect cap to capExceeded before compliance', () => {
    expect(routeAfterRevisionValidator({
      validationResult: { verdict: 'PATCH', tier1: null, tier2: null, tier3: null },
      patchAttempts: MAX_PATCH_ATTEMPTS,
      architectAttempts: MAX_ARCHITECT_ATTEMPTS,
    } as any)).toBe('capExceeded');
  });

  it('routes PATCH with patch attempts remaining to patcher', () => {
    expect(routeAfterRevisionValidator({
      validationResult: { verdict: 'PATCH', tier1: null, tier2: null, tier3: null },
      patchAttempts: MAX_PATCH_ATTEMPTS - 1,
      architectAttempts: MAX_ARCHITECT_ATTEMPTS,
    } as any)).toBe('patcher');
  });
});

describe('buildRevisionPipeline', () => {
  it('compiles without state/node name collisions', () => {
    // A minimal stand-in for BaseCheckpointSaver. The graph compile only inspects shape.
    const fakeCheckpointer = {
      getTuple: () => Promise.resolve(undefined),
      list: async function* () {},
      put: async () => ({ configurable: { thread_id: 'x' } }),
      putWrites: async () => {},
      getNextVersion: () => 1,
    } as any;
    expect(() => buildRevisionPipeline(fakeCheckpointer)).not.toThrow();
  });
});
