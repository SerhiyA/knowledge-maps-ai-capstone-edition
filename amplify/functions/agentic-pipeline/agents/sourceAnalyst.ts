import { z } from 'zod';
import { writeMessage } from '../../_shared/utils/agenticMessages';
import { buildSourceAnalystPrompt } from '../prompts/sourceAnalystPrompt';
import { AgenticModels } from '../utils/aiClient';
import { getVectorStoreService } from '../../_services/vectorStore';
import type { PipelineState, SourceAnalysis } from '../graph/state';

const SourceAnalysisSchema = z.object({
  keyConcepts: z.array(z.object({
    concept: z.string(),
    subTopic: z.string(),
    atomicFacts: z.array(z.string()),
  })),
  suggestedStructure: z.array(z.string()),
});

export async function sourceAnalystNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  if (!state.vectorStoreId || !state.generationBrief) {
    return { error: 'Source Analyst requires a vector store and generation brief' };
  }

  await writeMessage(state.sessionId, 'assistant', 'Analyzing uploaded files...', 'SourceAnalyst');

  const prompt = buildSourceAnalystPrompt(state.generationBrief);
  const vectorStore = getVectorStoreService(state.ragMode);

  let sourceAnalysis: SourceAnalysis;
  try {
    const result = await vectorStore.query({
      storeId: state.vectorStoreId,
      prompt,
      model: AgenticModels.sourceAnalyst,
      schema: SourceAnalysisSchema,
      maxOutputTokens: 10000,
    });
    sourceAnalysis = {
      keyConcepts: result.output.keyConcepts,
      suggestedStructure: result.output.suggestedStructure,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: `Source Analyst failed: ${message.substring(0, 200)}` };
  }

  await writeMessage(
    state.sessionId,
    'assistant',
    `Extracted ${sourceAnalysis.keyConcepts.length} key concepts across ${sourceAnalysis.suggestedStructure.length} sub-topics from uploaded files`,
    'SourceAnalyst',
  );

  return {
    sourceAnalysis,
    currentAgent: 'SourceAnalyst',
  };
}
