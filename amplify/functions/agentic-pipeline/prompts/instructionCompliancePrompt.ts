import type { GeneratedMap } from '../graph/state';

interface BuildArgs {
  instruction: string;
  previousMap: GeneratedMap;
  revisedMap: GeneratedMap;
}

export function buildInstructionCompliancePrompt({ instruction, previousMap, revisedMap }: BuildArgs): string {
  return `You are the Instruction Compliance Checker for a concept map editor.

The user asked for a change. Compare the previous map to the revised map and decide whether the change was actually applied.

User instruction:
${instruction}

Previous map (JSON):
${JSON.stringify(previousMap, null, 2)}

Revised map (JSON):
${JSON.stringify(revisedMap, null, 2)}

Respond with ONLY valid JSON in this shape:
{
  "followed": boolean,
  "addressed": ["which sub-asks were honored"],
  "missing":   ["which sub-asks were NOT honored"],
  "notes": "one or two sentences explaining what changed"
}
`;
}
