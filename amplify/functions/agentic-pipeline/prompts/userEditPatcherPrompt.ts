import type { GeneratedMap, GenerationBrief } from '../graph/state';

interface BuildArgs {
  currentMap: GeneratedMap;
  instruction: string;
  brief: GenerationBrief | null;
}

export function buildUserEditPatcherPrompt({ currentMap, instruction, brief }: BuildArgs): string {
  const briefBlock = brief
    ? `Topic: ${brief.confirmedTopic}\nAudience: ${brief.targetAudience}\nScope: ${brief.scopeBoundaries}\n`
    : '';
  return `You are the User Edit Patcher. The user wants a focused change applied to an existing concept map. Apply the change and return the COMPLETE map (full nodes + edges arrays).

${briefBlock}
Current map (JSON):
${JSON.stringify(currentMap, null, 2)}

User instruction:
${instruction}

Rules:
- Preserve nodes/edges the user did not ask to change. Keep their ids stable.
- For new nodes, assign ids that do not collide with existing ids.
- Edge labels should still be specific verbs.
- The user's instruction overrides any structural defaults (depth, branching, node count). Do what the user asked.

Respond with ONLY valid JSON: { "nodes": [...], "edges": [...] }. No markdown.
`;
}
