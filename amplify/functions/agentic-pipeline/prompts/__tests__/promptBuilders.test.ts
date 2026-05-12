import { describe, expect, it } from 'vitest';
import { buildArchitectPrompt } from '.././architectPrompt';
import { buildIntentRefinerPrompt } from '.././intentRefinerPrompt';
import { buildPatchPrompt } from '.././patcherPrompt';
import type { GeneratedMap, GenerationBrief, SourceAnalysis, Tier3Result, ValidationResult } from '../../graph/state';

function makeTier3(overrides: Partial<Tier3Result> = {}): Tier3Result {
  return {
    coverageScore: 0.53,
    coveredConcepts: ['Concept A', 'Concept B'],
    missingConcepts: ['Testability', 'Fault Tolerance', 'Architecture Quantum'],
    contradictions: [],
    ungroundedConcepts: [],
    ...overrides,
  };
}

function withTier3(base: ValidationResult, tier3: Tier3Result): ValidationResult {
  return { ...base, tier3 };
}

const brief: GenerationBrief = {
  confirmedTopic: 'Distributed Systems',
  targetAudience: 'beginner engineers',
  scopeBoundaries: 'Core distributed systems concepts',
  focusQuestion: 'What are the foundational distributed systems concepts?',
  userInstructions: [],
  courseDescription: 'A course about distributed systems',
};

const map: GeneratedMap = {
  nodes: [
    { id: 1, label: 'Distributed Systems', description: 'Systems with cooperating networked components.' },
    { id: 2, label: 'Consensus', description: 'Agreement across nodes despite failures.' },
  ],
  edges: [
    { from: 1, to: 2, label: 'requires' },
  ],
};

const validation: ValidationResult = {
  verdict: 'PATCH',
  tier1: {
    passed: true,
    failures: [],
  },
  tier2: {
    scores: {
      propositionQuality: { score: 2, reasoning: 'Some propositions are vague.' },
      linkingWordSpecificity: { score: 3, reasoning: 'Edges are specific.' },
      hierarchicalCoherence: { score: 3, reasoning: 'Hierarchy is coherent.' },
      conceptGranularityConsistency: { score: 3, reasoning: 'Granularity is consistent.' },
      vocabularyCalibration: { score: 3, reasoning: 'Vocabulary fits the audience.' },
      domainCoverage: { score: 3, reasoning: 'Coverage is broad enough.' },
      promptAlignment: { score: 3, reasoning: 'Aligned with prompt.' },
      nodeDescriptionQuality: { score: 3, reasoning: 'Descriptions are useful.' },
    },
    overallVerdict: 'PATCH',
    failedDimensions: ['propositionQuality'],
  },
  tier3: null,
};

describe('agentic prompt builders', () => {
  it('uses the child-map node count range for child patch prompts', () => {
    const prompt = buildPatchPrompt(map, validation, true);

    expect(prompt).toContain('same node count range (8-15)');
  });

  it('uses the root-map node count range for root patch prompts', () => {
    const prompt = buildPatchPrompt(map, validation, false);

    expect(prompt).toContain('same node count range (15-25)');
  });

  it('includes regeneration feedback in architect prompts', () => {
    const prompt = buildArchitectPrompt({
      brief,
      validationResult: validation,
    });

    expect(prompt).toContain('previous version of this map failed validation');
    expect(prompt).toContain('Some propositions are vague.');
  });

  it('uses the with-context intent refiner prompt when pending user messages exist', () => {
    const prompt = buildIntentRefinerPrompt({
      userTopic: 'Architecture',
      courseDescription: '',
      focusAreas: '',
      audienceInfo: '',
      pendingUserMessages: ['Software architecture for backend systems'],
    });

    expect(prompt).toContain("User's original topic: Architecture");
    expect(prompt).toContain('- Software architecture for backend systems');
    expect(prompt).toContain('Do NOT ask for more clarification');
  });
});

describe('buildArchitectPrompt — Tier 3 source-grounding feedback', () => {
  it('surfaces missing concepts as candidates (not requirements) when coverage is below 60%', () => {
    const validation = withTier3(validation_passing_tier2(), makeTier3({ coverageScore: 0.53 }));
    const prompt = buildArchitectPrompt({ brief, validationResult: validation });

    expect(prompt).toContain('SOURCE GROUNDING');
    expect(prompt).toContain('53%');
    expect(prompt).toContain('60%');
    expect(prompt).toContain('Testability');
    expect(prompt).toContain('Fault Tolerance');
    // The framing must be permissive, not a checklist.
    expect(prompt).toMatch(/do not need to add all|optional|do not need to include all|leave the rest/i);
    // Must not use forcing language like "MUST include these concepts".
    expect(prompt).not.toMatch(/must include (these|all)/i);
  });

  it('omits the Tier 3 candidate block when coverage already meets 60% and there are no contradictions', () => {
    const validation = withTier3(validation_passing_tier2(), makeTier3({
      coverageScore: 0.72,
      missingConcepts: [],
      contradictions: [],
    }));
    const prompt = buildArchitectPrompt({ brief, validationResult: validation });

    expect(prompt).not.toContain('SOURCE GROUNDING');
  });

  it('surfaces contradictions separately and flags them as must-fix (not creative-choice)', () => {
    const validation = withTier3(validation_passing_tier2(), makeTier3({
      coverageScore: 0.8,
      missingConcepts: [],
      contradictions: ['Node "X" says A but the source material says B'],
    }));
    const prompt = buildArchitectPrompt({ brief, validationResult: validation });

    expect(prompt).toContain('CONTRADICTIONS');
    expect(prompt).toContain('Node "X" says A');
    expect(prompt).toMatch(/must|fix/i);
  });

  it('includes the previous failed map for context on a validation-failure regen, framed as a previous attempt (not a revision)', () => {
    const previousMap: GeneratedMap = {
      nodes: [
        { id: 1, label: 'OldRoot', description: 'd' },
        { id: 2, label: 'OldChild', description: 'd' },
      ],
      edges: [{ from: 1, to: 2, label: 'has' }],
    };
    const prompt = buildArchitectPrompt({
      brief,
      validationResult: withTier3(validation_passing_tier2(), makeTier3({ coverageScore: 0.53 })),
      previousMap,
    });

    expect(prompt).toContain('PREVIOUS ATTEMPT');
    expect(prompt).toContain('OldRoot');
    expect(prompt).toContain('OldChild');
    // The "revision" framing is for the user-edit flow; on validation regen we must NOT
    // use it (it would tell the model to honour a user instruction that doesn't exist).
    expect(prompt).not.toContain('USER REVISION INSTRUCTION');
  });
});

describe('buildPatchPrompt — Tier 3 candidates and source analysis', () => {
  it('lists candidate missing concepts and explicitly permits adding 1–3 nodes when coverage is below 60%', () => {
    const validation = withTier3(validation_passing_tier2(), makeTier3({
      coverageScore: 0.53,
      missingConcepts: ['Foo', 'Bar', 'Baz'],
    }));
    const prompt = buildPatchPrompt(map, validation, { isChildMap: false });

    expect(prompt).toContain('Foo');
    expect(prompt).toContain('Bar');
    expect(prompt).toMatch(/may add/i);
    expect(prompt).toMatch(/1[–\-]3/); // "1-3" or "1–3"
    // No checklist-style language.
    expect(prompt).not.toMatch(/must add all|add every/i);
  });

  it('keeps the strict "no add/remove" default when source-grounding coverage already meets 60%', () => {
    const validation = withTier3(validation_passing_tier2(), makeTier3({
      coverageScore: 0.72,
      missingConcepts: [],
    }));
    const prompt = buildPatchPrompt(map, validation, { isChildMap: false });

    expect(prompt).toMatch(/Do NOT add|Default: do not add/i);
    expect(prompt).not.toMatch(/may add 1[–\-]3/i);
  });

  it('includes source-analysis context (concepts + atomic facts) when provided, so the patcher can write proper labels for added nodes', () => {
    const sourceAnalysis: SourceAnalysis = {
      keyConcepts: [
        { concept: 'Testability', subTopic: 'Quality attributes', atomicFacts: ['Testability is the degree to which a system supports testing.'] },
        { concept: 'Fault Tolerance', subTopic: 'Resilience', atomicFacts: ['Fault tolerance is the ability to continue operating despite failures.'] },
      ],
      suggestedStructure: ['Quality attributes', 'Resilience'],
    };
    const validation = withTier3(validation_passing_tier2(), makeTier3({
      coverageScore: 0.53,
      missingConcepts: ['Testability'],
    }));
    const prompt = buildPatchPrompt(map, validation, { isChildMap: false, sourceAnalysis });

    expect(prompt).toContain('Testability is the degree to which');
  });

  it('still supports the old positional `isChildMap` argument for back-compat (boolean shorthand)', () => {
    const prompt = buildPatchPrompt(map, validation, true);
    expect(prompt).toContain('same node count range (8-15)');
  });
});

function validation_passing_tier2(): ValidationResult {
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
        domainCoverage: { score: 2, reasoning: 'some gaps' },
        promptAlignment: { score: 3, reasoning: 'ok' },
        nodeDescriptionQuality: { score: 3, reasoning: 'ok' },
      },
      overallVerdict: 'PATCH',
      failedDimensions: ['domainCoverage'],
    },
    tier3: null,
  };
}

describe('buildArchitectPrompt — revision context', () => {
  const previousMap = {
    nodes: [{ id: 1, label: 'X', description: 'd' }],
    edges: [],
  };

  it('includes previousMap and userRevisionInstruction sections when provided', () => {
    const prompt = buildArchitectPrompt({
      brief,
      previousMap,
      userRevisionInstruction: 'replace the testing branch with deployment',
    });
    expect(prompt).toContain('PREVIOUS MAP');
    expect(prompt).toContain('"label": "X"');
    expect(prompt).toContain('USER REVISION INSTRUCTION');
    expect(prompt).toContain('replace the testing branch with deployment');
  });

  it('omits revision sections when not provided (back-compat with current callers)', () => {
    const prompt = buildArchitectPrompt({ brief });
    expect(prompt).not.toContain('PREVIOUS MAP');
    expect(prompt).not.toContain('USER REVISION INSTRUCTION');
  });
});

