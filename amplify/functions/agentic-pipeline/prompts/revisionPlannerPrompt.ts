import type { GeneratedMap } from '../graph/state';

interface BuildArgs {
  currentMap: GeneratedMap;
  instruction: string;
  hasVectorStore: boolean;
  isChildMap: boolean;
}

export function buildRevisionPlannerPrompt({ currentMap, instruction, hasVectorStore, isChildMap }: BuildArgs): string {
  const summary = `${currentMap.nodes.length} nodes, ${currentMap.edges.length} edges`;
  const labels = currentMap.nodes.map((n) => n.label).join(', ');
  return `You are the Revision Planner for a concept map editor.

Decide whether the user's instruction calls for a SURGICAL PATCH (a few targeted edits) or a FULL REGENERATION (broad restructuring).

Current map: ${summary}.
Map type: ${isChildMap ? 'child map' : 'root map'}.
Source material available: ${hasVectorStore ? 'yes' : 'no'}.

Node labels: ${labels}

User instruction:
${instruction}

Choose 'patch' for: renames, label tweaks, edge wording, description rewrites, adding/removing/replacing a small number of nodes (≤3), local branch cleanup, tone changes.
Choose 'regenerate' for: changing the root topic, replacing multiple branches, asking for a different organising principle, audience change, source-driven restructuring.

Set sourceAnalysisNeeded=true ONLY if you choose 'regenerate' AND the instruction needs grounding in source material (e.g., 'add what the textbook says about X').

Respond with ONLY valid JSON in this shape:
{ "strategy": "patch" | "regenerate", "sourceAnalysisNeeded": boolean, "reason": "one short sentence" }
`;
}
