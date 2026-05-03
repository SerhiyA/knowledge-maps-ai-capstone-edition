import OpenAI from 'openai';
import { getAiApiService } from '../../_services/aiApi';
import { SupportedAiModels } from '../../_shared/types/aiModels';

export const AgenticModels = {
  intentRefiner: SupportedAiModels.GPT_5_MINI,
  architect: SupportedAiModels.GPT_5_MINI,
  patcher: SupportedAiModels.GPT_5_MINI,
  sourceAnalyst: SupportedAiModels.GPT_5_4_MINI,
  pedagogicalEvaluator: SupportedAiModels.GEMINI_3_1_FLASH_LITE,
  sourceGroundingEvaluator: SupportedAiModels.GEMINI_3_1_FLASH_LITE,
} as const;

export function getAgenticAiService(model: SupportedAiModels) {
  return getAiApiService(model);
}

let memoizedOpenAi: OpenAI | null = null;

export function getAgenticOpenAiClient(): OpenAI | null {
  if (memoizedOpenAi) return memoizedOpenAi;

  const apiKey = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
  if (!apiKey) return null;

  memoizedOpenAi = new OpenAI({ apiKey });
  return memoizedOpenAi;
}

export function requireAgenticOpenAiClient(): OpenAI {
  const client = getAgenticOpenAiClient();
  if (!client) throw new Error('OpenAI API key not configured');
  return client;
}
