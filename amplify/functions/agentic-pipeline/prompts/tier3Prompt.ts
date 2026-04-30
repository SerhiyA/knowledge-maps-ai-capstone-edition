import type { GeneratedMap, SourceAnalysis } from '../graph/state';

export function buildTier3Prompt(map: GeneratedMap, sourceAnalysis: SourceAnalysis): string {
  const mapJson = JSON.stringify(map, null, 2);

  const conceptsList = sourceAnalysis.keyConcepts
    .map((c) => `- ${c.concept} (${c.subTopic}): ${c.atomicFacts.join('; ')}`)
    .join('\n');

  return `You are a source grounding evaluator for concept maps. Your job is to check whether a generated concept map faithfully represents the uploaded source material.

CONCEPT MAP (JSON):
${mapJson}

KEY CONCEPTS EXTRACTED FROM SOURCE FILES:
${conceptsList}

Perform THREE checks:

1. COVERAGE CHECK: For each extracted key concept, determine if it appears in the map (directly as a node label, or via a clearly related node). List which concepts are covered and which are missing.

2. CONTRADICTION CHECK: Identify any node-edge-node propositions in the map that contradict information from the source material. A contradiction means the map states something the source explicitly disagrees with.

3. UNGROUNDED CHECK: Identify any map nodes whose concepts have NO grounding in the source material. Note: some ungrounded concepts are acceptable (the LLM may add necessary bridging or contextual concepts).

Respond with ONLY valid JSON:
{
  "coveredConcepts": ["concept1", "concept2"],
  "missingConcepts": ["concept3"],
  "contradictions": ["Description of contradiction 1"],
  "ungroundedConcepts": ["Node label with no source grounding"]
}

No markdown, no explanation. Only valid JSON.`;
}

