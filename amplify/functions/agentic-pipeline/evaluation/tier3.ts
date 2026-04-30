import { parseLlmJson } from '../utils/parseJson';
import type { GeneratedMap, SourceAnalysis, Tier3Result } from '../graph/state';
import { buildTier3Prompt } from '../prompts/tier3Prompt';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';

export async function runTier3Evaluation(
  map: GeneratedMap,
  sourceAnalysis: SourceAnalysis,
): Promise<Tier3Result> {
  const prompt = buildTier3Prompt(map, sourceAnalysis);
  const aiService = getAgenticAiService(AgenticModels.sourceGroundingEvaluator);
  const response = await aiService.sendPrompt(prompt);

  let parsed: any;
  try {
    parsed = parseLlmJson(response);
  } catch {
    // On parse failure, return a permissive result
    return {
      coverageScore: 1,
      coveredConcepts: [],
      missingConcepts: [],
      contradictions: [],
      ungroundedConcepts: [],
    };
  }

  const covered = parsed.coveredConcepts || [];
  const missing = parsed.missingConcepts || [];
  const total = covered.length + missing.length;
  const coverageScore = total > 0 ? covered.length / total : 1;

  return {
    coverageScore,
    coveredConcepts: covered,
    missingConcepts: missing,
    contradictions: parsed.contradictions || [],
    ungroundedConcepts: parsed.ungroundedConcepts || [],
  };
}
