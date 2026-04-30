import type { GeneratedMap, GenerationBrief, DimensionScore } from '../graph/state';
import { parseLlmJson } from '../utils/parseJson';
import { buildTier2Prompt } from '../prompts/tier2Prompt';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';

export interface Tier2Result {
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
}

function computeVerdict(scores: Record<string, DimensionScore>): {
  overallVerdict: 'PASS' | 'PATCH' | 'REJECT_QUALITY';
  failedDimensions: string[];
} {
  const dims = Object.entries(scores);
  const failedDims = dims.filter(([, s]) => s.score === 1).map(([name]) => name);
  const acceptableDims = dims.filter(([, s]) => s.score === 2).map(([name]) => name);

  if (failedDims.length >= 4) {
    return { overallVerdict: 'REJECT_QUALITY', failedDimensions: failedDims };
  }

  if (failedDims.length > 0 || acceptableDims.length > 2) {
    return { overallVerdict: 'PATCH', failedDimensions: [...failedDims, ...acceptableDims] };
  }

  return { overallVerdict: 'PASS', failedDimensions: [] };
}

export async function runTier2Evaluation(map: GeneratedMap, brief: GenerationBrief): Promise<Tier2Result> {
  const prompt = buildTier2Prompt(map, brief);
  const aiService = getAgenticAiService(AgenticModels.pedagogicalEvaluator);
  const response = await aiService.sendPrompt(prompt);

  let scores: Record<string, DimensionScore>;
  try {
    scores = parseLlmJson(response);
  } catch {
    const defaultScore: DimensionScore = { score: 2, reasoning: 'Evaluation parse error — defaulting to acceptable' };
    scores = {
      propositionQuality: defaultScore,
      linkingWordSpecificity: defaultScore,
      hierarchicalCoherence: defaultScore,
      conceptGranularityConsistency: defaultScore,
      vocabularyCalibration: defaultScore,
      domainCoverage: defaultScore,
      promptAlignment: defaultScore,
      nodeDescriptionQuality: defaultScore,
    };
  }

  const { overallVerdict, failedDimensions } = computeVerdict(scores);

  return {
    scores: scores as Tier2Result['scores'],
    overallVerdict,
    failedDimensions,
  };
}
