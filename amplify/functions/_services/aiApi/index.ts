import type { IAiApiService } from './types';
import { GptService } from './implementations/GptService';
import { GeminiFlashLiteService } from './implementations/GeminiFlashLite.service';
import { SupportedAiModels, type TSupportedAiModels } from '../../_shared/types/aiModels';

function getAiApiService(model: TSupportedAiModels): IAiApiService {
  const openaiKey = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  switch (model) {
    case SupportedAiModels.GPT_4O_MINI:
    case SupportedAiModels.GPT_5_MINI:
    case SupportedAiModels.GPT_5_4_MINI:
    case SupportedAiModels.GPT_O4_MINI:
      return new GptService(openaiKey, model);

    case SupportedAiModels.GEMINI_2_5_FLASH:
    case SupportedAiModels.GEMINI_2_5_FLASH_LITE:
    case SupportedAiModels.GEMINI_3_1_FLASH_LITE:
      if (!geminiKey) throw new Error('GEMINI_API_KEY is not configured');
      return new GeminiFlashLiteService(geminiKey, model);

    default:
      throw new Error(`Unsupported model: ${model}`);
  }
}

export { getAiApiService };
export type { IAiApiService };
