import OpenAI from 'openai';
import { getAiApiService } from '../../_services/aiApi';
import { SupportedAiModels } from '../../_shared/types/aiModels';

export const AgenticModels = {
  intentRefiner: SupportedAiModels.GPT_5_MINI,
  architect: SupportedAiModels.GPT_5_MINI,
  patcher: SupportedAiModels.GPT_5_MINI,
  sourceAnalyst: SupportedAiModels.GPT_5_MINI,
  pedagogicalEvaluator: SupportedAiModels.GEMINI_2_5_FLASH,
  sourceGroundingEvaluator: SupportedAiModels.GEMINI_2_5_FLASH,
} as const;

export function getAgenticAiService(model: SupportedAiModels) {
  return getAiApiService(model);
}

export function getAgenticOpenAiClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
  if (!apiKey) return null;

  return new OpenAI({ apiKey });
}

export function requireAgenticOpenAiClient(): OpenAI {
  const client = getAgenticOpenAiClient();
  if (!client) throw new Error('OpenAI API key not configured');

  return client;
}
