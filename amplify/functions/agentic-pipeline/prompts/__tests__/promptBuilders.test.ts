import { describe, expect, it } from 'vitest';
import { buildArchitectPrompt } from '.././architectPrompt';
import { buildIntentRefinerPrompt } from '.././intentRefinerPrompt';
import { buildPatchPrompt } from '.././patcherPrompt';
import type { GeneratedMap, GenerationBrief, ValidationResult } from '../../graph/state';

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

