import type { IAiApiService } from '../../_services/aiApi/types';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import { buildUserEditPatcherPrompt } from '../prompts/userEditPatcherPrompt';
import type { GeneratedMap, GenerationBrief } from '../graph/state';

interface RunArgs {
  currentMap: GeneratedMap;
  instruction: string;
  brief: GenerationBrief | null;
}

interface RunOpts {
  aiService?: IAiApiService;
}

export async function runUserEditPatcher(args: RunArgs, opts: RunOpts = {}): Promise<GeneratedMap> {
  const ai = opts.aiService ?? getAgenticAiService(AgenticModels.patcher);
  const prompt = buildUserEditPatcherPrompt(args);
  const graph = await ai.generateGraph(prompt);
  return { nodes: graph.nodes, edges: graph.edges };
}
