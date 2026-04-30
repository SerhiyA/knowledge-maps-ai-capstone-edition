import type { GeneratedMap, GenerationBrief } from '../graph/state';

export function buildTier2Prompt(map: GeneratedMap, brief: GenerationBrief): string {
  const mapJson = JSON.stringify(map, null, 2);

  return `You are an expert evaluator of educational concept maps. You will evaluate a concept map for pedagogical quality.

CONCEPT MAP (JSON):
${mapJson}

GENERATION BRIEF:
- Topic: ${brief.confirmedTopic}
- Target audience: ${brief.targetAudience}
- Scope: ${brief.scopeBoundaries}
- Focus question: ${brief.focusQuestion}

Score EACH of the following 8 dimensions independently on a 1-3 scale:
1 = Fail, 2 = Acceptable, 3 = Good

For EACH dimension, provide a "score" (1, 2, or 3) and "reasoning" (1-2 sentences explaining why).

DIMENSIONS:

1. propositionQuality: Does each node-edge-node triple form a meaningful, accurate, readable statement?
2. linkingWordSpecificity: Do edge labels use specific, informative relationship words rather than generic ones like "includes" or "relates to"?
3. hierarchicalCoherence: Does the map follow a clear general-to-specific gradient? Is each parent genuinely superordinate to its children?
4. conceptGranularityConsistency: Are sibling nodes at comparable levels of abstraction?
5. vocabularyCalibration: Is the language appropriate for the target audience (${brief.targetAudience})?
6. domainCoverage: Are the major sub-topics of "${brief.confirmedTopic}" represented?
7. promptAlignment: Does the map address the user's stated topic and instructions?
8. nodeDescriptionQuality: Are node descriptions concise, explanatory, and useful for a learner encountering the concept for the first time?

Respond with ONLY valid JSON in this exact format:
{
  "propositionQuality": { "score": <1|2|3>, "reasoning": "..." },
  "linkingWordSpecificity": { "score": <1|2|3>, "reasoning": "..." },
  "hierarchicalCoherence": { "score": <1|2|3>, "reasoning": "..." },
  "conceptGranularityConsistency": { "score": <1|2|3>, "reasoning": "..." },
  "vocabularyCalibration": { "score": <1|2|3>, "reasoning": "..." },
  "domainCoverage": { "score": <1|2|3>, "reasoning": "..." },
  "promptAlignment": { "score": <1|2|3>, "reasoning": "..." },
  "nodeDescriptionQuality": { "score": <1|2|3>, "reasoning": "..." }
}

No markdown, no explanation outside the JSON.`;
}

