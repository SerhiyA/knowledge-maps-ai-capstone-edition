import type { IAiApiService } from "./types";

import { GptService } from "./implementations/GptService";
import { GeminiFlashLiteService } from "./implementations/GeminiFlashLite.service";
import type { TSupportedAiModels } from "../../_shared/types/aiModels";
import { SupportedAiModels } from "../../_shared/types/aiModels";

function getAiApiService(model: TSupportedAiModels): IAiApiService {
    const openaiKey = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    console.log(`Model RECEIVED __: ${model} ${geminiKey}`);

    try {
        switch (model) {
            case SupportedAiModels.GPT_4O_MINI:
                return new GptService(openaiKey, model);
            case SupportedAiModels.GPT_5_MINI:
                return new GptService(openaiKey, model);
            case SupportedAiModels.GPT_O4_MINI:
                return new GptService(openaiKey, model);
            case SupportedAiModels.GEMINI_2_5_FLASH:
                if (!geminiKey) throw new Error('GEMINI_API_KEY is not configured');
                return new GeminiFlashLiteService(geminiKey, model);
            case SupportedAiModels.GEMINI_2_5_FLASH_LITE:
                if (!geminiKey) throw new Error('GEMINI_API_KEY is not configured');
                return new GeminiFlashLiteService(geminiKey, model);
            default:
                throw new Error(`Unsupported model: ${model}`);
        }        
    } catch (error) {
        console.error(`Error getting AI API service: ${error}`);
        console.log(error);
        // @ts-ignore
        console.log(error?.message || 'No message');
        console.log('ERROR: end');
        throw error;
    }

}

export { getAiApiService };
export type { IAiApiService };