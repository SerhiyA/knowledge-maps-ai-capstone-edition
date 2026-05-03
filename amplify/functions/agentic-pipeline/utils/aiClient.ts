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
