import { z } from 'zod';
import type { IAiApiService } from '../../_services/aiApi/types';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import { buildRevisionPlannerPrompt } from '../prompts/revisionPlannerPrompt';
import type { GeneratedMap, RevisionPlan } from '../graph/state';

const PlanSchema = z.object({
  strategy: z.enum(['patch', 'regenerate']),
  sourceAnalysisNeeded: z.boolean(),
  reason: z.string(),
});

interface RunArgs {
  currentMap: GeneratedMap;
  instruction: string;
  hasVectorStore: boolean;
  isChildMap: boolean;
}

interface RunOpts {
  aiService?: IAiApiService;
}

export async function runRevisionPlanner(args: RunArgs, opts: RunOpts = {}): Promise<RevisionPlan> {
  const ai = opts.aiService ?? getAgenticAiService(AgenticModels.intentRefiner);
  const prompt = buildRevisionPlannerPrompt(args);
  try {
    const raw = await ai.sendPrompt(prompt);
    return PlanSchema.parse(raw);
  } catch {
    return { strategy: 'regenerate', sourceAnalysisNeeded: false, reason: 'fallback: planner output invalid' };
  }
}
