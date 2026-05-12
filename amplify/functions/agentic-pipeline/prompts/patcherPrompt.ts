import type { GeneratedMap, SourceAnalysis, ValidationResult } from '../graph/state';
import { COVERAGE_ACCEPTANCE_THRESHOLD, formatTier3Feedback } from './shared';

export interface PatchPromptOptions {
  isChildMap?: boolean;
  /** Source-analysis context. When provided, the patcher can write proper labels and
   *  descriptions for nodes it adds to address Tier 3 coverage gaps. */
  sourceAnalysis?: SourceAnalysis | null;
}

export function buildPatchPrompt(
  map: GeneratedMap,
  validation: ValidationResult,
  optsOrIsChildMap: PatchPromptOptions | boolean = {},
): string {
  // Back-compat: callers used to pass a plain boolean for `isChildMap`.
  const opts: PatchPromptOptions =
    typeof optsOrIsChildMap === 'boolean' ? { isChildMap: optsOrIsChildMap } : optsOrIsChildMap;
  const { isChildMap = false, sourceAnalysis = null } = opts;

  const mapJson = JSON.stringify(map, null, 2);
  const nodeCount = isChildMap ? '8-15' : '15-25';

  const failedDims = validation.tier2?.failedDimensions || [];
  const scores = validation.tier2?.scores || {};

  const failureDetails = failedDims.map((dim) => {
    const score = (scores as any)[dim];
    return `- ${dim}: score ${score?.score}/3 — ${score?.reasoning}`;
  }).join('\n');

  // When source-grounding coverage is under the acceptance bar, the patcher is the
  // only writer in the loop that can actually fix it. Relax the "no add/remove" rule
  // just enough to let it lift coverage above 60% — without forcing it to include
  // every missing concept.
  const tier3 = validation.tier3;
  const coverageBelow =
    !!tier3 && tier3.coverageScore < COVERAGE_ACCEPTANCE_THRESHOLD && tier3.missingConcepts.length > 0;
  const addNodesRule = coverageBelow
    ? `2. Default: do not add or remove nodes. Exception: source-grounding coverage is below ${Math.round(COVERAGE_ACCEPTANCE_THRESHOLD * 100)}% (currently ${Math.round((tier3!.coverageScore) * 100)}%). You MAY add 1–3 new nodes drawn from the candidate-concepts list below, just enough to lift coverage above the threshold. Adding more is allowed but not required; pick concepts that integrate cleanly into the existing tree.`
    : `2. Do NOT add or remove nodes unless explicitly required (e.g., granularity fix needs splitting a node).`;

  const tier3Block = formatTier3Feedback(tier3);
  const tier3Section = tier3Block ? `\n\n${tier3Block}` : '';

  const sourceAnalysisSection =
    sourceAnalysis && coverageBelow
      ? `\n\nSOURCE ANALYSIS (use this when writing labels/descriptions for any nodes you add):
${sourceAnalysis.keyConcepts.map((c) => `- ${c.concept}: ${c.atomicFacts[0] || ''}`).join('\n')}`
      : '';

  return `You are a concept map patcher. Your job is to surgically repair specific quality issues in an existing concept map WITHOUT regenerating the entire map.

CURRENT MAP (JSON):
${mapJson}

QUALITY ISSUES TO FIX:
${failureDetails}${tier3Section}${sourceAnalysisSection}

RULES:
1. ONLY modify the specific elements flagged above. Preserve everything else exactly.
${addNodesRule}
3. Keep existing node IDs stable — only change labels, descriptions, or edge labels on existing nodes. New nodes (if added per rule 2 exception) take fresh IDs.
4. If fixing edge labels: replace generic labels ("includes", "relates to", "has") with specific, varied relationship verbs.
5. If fixing descriptions: make them concise, explanatory, and useful for a novice learner.
6. If fixing vocabulary: simplify jargon for the target audience.
7. If fixing granularity: swap concepts at incorrect abstraction levels with better-fitting ones at comparable scope.
8. Maintain structural validity: same node count range (${nodeCount}), same tree structure, same root.

Return the COMPLETE patched map as JSON (all nodes and edges, not just the changed ones):
{
  "nodes": [...],
  "edges": [...]
}

No markdown, no explanation. Only valid JSON.`;
}

