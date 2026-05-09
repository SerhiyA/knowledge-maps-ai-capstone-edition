import { z } from 'zod';
import type { IAiApiService } from '../../_services/aiApi/types';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import { buildInstructionCompliancePrompt } from '../prompts/instructionCompliancePrompt';
import type { GeneratedMap, InstructionComplianceResult } from '../graph/state';

const Schema = z.object({
  followed: z.boolean(),
  addressed: z.array(z.string()),
  missing: z.array(z.string()),
  notes: z.string(),
});

interface RunArgs {
  instruction: string;
  previousMap: GeneratedMap;
  revisedMap: GeneratedMap;
}

interface RunOpts {
  aiService?: IAiApiService;
}

export async function runInstructionCompliance(args: RunArgs, opts: RunOpts = {}): Promise<InstructionComplianceResult> {
  const ai = opts.aiService ?? getAgenticAiService(AgenticModels.intentRefiner);
  const prompt = buildInstructionCompliancePrompt(args);
  try {
    const raw = await ai.sendPrompt(prompt);
    return Schema.parse(raw);
  } catch {
    return { followed: false, addressed: [], missing: [args.instruction], notes: 'fallback: compliance check could not parse model output' };
  }
}
