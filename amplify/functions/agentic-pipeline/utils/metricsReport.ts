import type { RagMode } from '../../_services/vectorStore';
import { log } from '../../_utils/logger';

// ---------------------------------------------------------------------------
// Generation report
// ---------------------------------------------------------------------------

export interface GenerationReportInput {
  sessionId: string;
  ragMode: RagMode;
  nodeCount: number;
  edgeCount: number;
  patchAttempts: number;
  architectAttempts: number;
  validationVerdict: string | null;
  vectorStoreId: string | null;
}

export interface GenerationReport extends GenerationReportInput {
  type: 'generation';
}

export function buildGenerationReport(input: GenerationReportInput): GenerationReport {
  return { type: 'generation', ...input };
}

// ---------------------------------------------------------------------------
// Revision report
// ---------------------------------------------------------------------------

export interface RevisionReportInput {
  sessionId: string;
  ragMode: RagMode;
  nodeCount: number;
  edgeCount: number;
  instructionFollowed: boolean | null;
  vectorStoreId: string | null;
}

export interface RevisionReport extends RevisionReportInput {
  type: 'revision';
}

export function buildRevisionReport(input: RevisionReportInput): RevisionReport {
  return { type: 'revision', ...input };
}

// ---------------------------------------------------------------------------
// Emit
// ---------------------------------------------------------------------------

export function emitMetricsReport(report: GenerationReport | RevisionReport): void {
  log.info('[METRICS-REPORT]', JSON.stringify(report));
}
