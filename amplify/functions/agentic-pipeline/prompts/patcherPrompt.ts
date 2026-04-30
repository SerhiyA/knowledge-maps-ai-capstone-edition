import type { GeneratedMap, ValidationResult } from '../graph/state';

export function buildPatchPrompt(map: GeneratedMap, validation: ValidationResult, isChildMap = false): string {
  const mapJson = JSON.stringify(map, null, 2);
  const nodeCount = isChildMap ? '8-15' : '15-25';

  const failedDims = validation.tier2?.failedDimensions || [];
  const scores = validation.tier2?.scores || {};

  const failureDetails = failedDims.map((dim) => {
    const score = (scores as any)[dim];
    return `- ${dim}: score ${score?.score}/3 — ${score?.reasoning}`;
  }).join('\n');

  return `You are a concept map patcher. Your job is to surgically repair specific quality issues in an existing concept map WITHOUT regenerating the entire map.

CURRENT MAP (JSON):
${mapJson}

QUALITY ISSUES TO FIX:
${failureDetails}

RULES:
1. ONLY modify the specific elements flagged above. Preserve everything else exactly.
2. Do NOT add or remove nodes unless explicitly required (e.g., granularity fix needs splitting a node).
3. Keep the same node IDs — only change labels, descriptions, or edge labels as needed.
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

