import { Annotation } from '@langchain/langgraph';
import type { RagMode } from '../../_services/vectorStore';

export interface GenerationBrief {
  confirmedTopic: string;
  targetAudience: string;
  scopeBoundaries: string;
  focusQuestion: string;
  userInstructions: string[];
  courseDescription: string;
}

export interface MapNode {
  id: number;
  label: string;
  description: string;
}

export interface MapEdge {
  from: number;
  to: number;
  label: string;
}

export interface GeneratedMap {
  nodes: MapNode[];
  edges: MapEdge[];
}

export interface DimensionScore {
  score: number;
  reasoning: string;
}

export interface Tier3Result {
  coverageScore: number;
  coveredConcepts: string[];
  missingConcepts: string[];
  contradictions: string[];
  ungroundedConcepts: string[];
}

export interface ValidationResult {
  verdict: 'PASS' | 'PATCH' | 'REJECT_STRUCTURAL' | 'REJECT_QUALITY';
  // tier1 is null on revalidation paths (after a Patcher run) — Patcher preserves
  // structure by design, so we skip the structural pass and only re-run tier 2/3.
  tier1: {
    passed: boolean;
    failures: string[];
  } | null;
  tier2: {
    scores: {
      propositionQuality: DimensionScore;
      linkingWordSpecificity: DimensionScore;
      hierarchicalCoherence: DimensionScore;
      conceptGranularityConsistency: DimensionScore;
      vocabularyCalibration: DimensionScore;
      domainCoverage: DimensionScore;
      promptAlignment: DimensionScore;
      nodeDescriptionQuality: DimensionScore;
    };
    overallVerdict: 'PASS' | 'PATCH' | 'REJECT_QUALITY';
    failedDimensions: string[];
  } | null;
  tier3: Tier3Result | null;
}

export interface SourceCitation {
  fileName: string;
  pageNumber?: number;
  quote: string;
}

export interface ExtractedConcept {
  concept: string;
  subTopic: string;
  atomicFacts: string[];
}

export interface SourceAnalysis {
  keyConcepts: ExtractedConcept[];
  suggestedStructure: string[];
}

export type RevisionStrategy = 'patch' | 'regenerate';

export interface RevisionPlan {
  strategy: RevisionStrategy;
  sourceAnalysisNeeded: boolean;
  reason: string;
}

export interface InstructionComplianceResult {
  followed: boolean;
  addressed: string[];
  missing: string[];
  notes: string;
}

export const PipelineState = Annotation.Root({
  // Initial request context
  userTopic: Annotation<string>(),
  courseDescription: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => '',
  }),
  focusAreas: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  audienceInfo: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  sessionId: Annotation<string>(),
  userId: Annotation<string>(),

  // Source material and course/map context
  assetPaths: Annotation<string[]>({
    reducer: (_prev, next) => next,
    default: () => [],
  }),
  vectorStoreId: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  ragMode: Annotation<RagMode>({
    reducer: (_prev, next) => next,
    default: () => 'VECTOR',
  }),
  parentConceptKey: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  compositeMapId: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  sourceAnalysis: Annotation<SourceAnalysis | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  // Human-in-the-loop clarification state
  pendingUserMessages: Annotation<string[]>({
    reducer: (current, update) => [...current, ...update],
    default: () => [],
  }),

  // Agent outputs passed between graph nodes
  generationBrief: Annotation<GenerationBrief | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  generatedMap: Annotation<GeneratedMap | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  validationResult: Annotation<ValidationResult | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  pendingQuestion: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  // Revision flow inputs/outputs
  userRevisionInstruction: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  previousMap: Annotation<GeneratedMap | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  revisionPlan: Annotation<RevisionPlan | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  instructionCompliance: Annotation<InstructionComplianceResult | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),

  // Pipeline control and observability
  patchAttempts: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  /** Number of full Architect runs in the current generation. Independent of
   *  patchAttempts (which is per-cycle). Used by the validator route to enforce
   *  a global cap on architect regenerations — see `evaluation/thresholds.ts`. */
  architectAttempts: Annotation<number>({
    reducer: (_prev, next) => next,
    default: () => 0,
  }),
  currentAgent: Annotation<string>({
    reducer: (_prev, next) => next,
    default: () => '',
  }),
  error: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
});
