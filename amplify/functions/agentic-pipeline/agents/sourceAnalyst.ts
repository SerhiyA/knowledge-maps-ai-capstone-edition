import { writeMessage } from '../utils/sessionManager';
import { parseLlmJson } from '../utils/parseJson';
import { buildSourceAnalystPrompt } from '../prompts/sourceAnalystPrompt';
import { AgenticModels, getAgenticOpenAiClient } from '../utils/aiClient';
import type { PipelineState, SourceAnalysis } from '../graph/state';

export async function sourceAnalystNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  if (!state.vectorStoreId || !state.generationBrief) {
    return { error: 'Source Analyst requires a vector store and generation brief' };
  }

  await writeMessage(state.sessionId, 'assistant', 'Analyzing uploaded files...', 'SourceAnalyst');

  const client = getAgenticOpenAiClient();
  if (!client) return { error: 'OpenAI API key not configured' };

  const prompt = buildSourceAnalystPrompt(state.generationBrief);

  const response = await client.responses.create({
    model: AgenticModels.sourceAnalyst,
    input: prompt,
    tools: [{
      type: 'file_search' as any,
      vector_store_ids: [state.vectorStoreId],
    }],
    max_output_tokens: 10000,
  });

  let sourceAnalysis: SourceAnalysis;
  
  try {
    const parsed = parseLlmJson(response.output_text);
    
    const keyConcepts = (parsed.keyConcepts || []).map((c: any) => ({
      concept: c.concept,
      subTopic: c.subTopic,
      atomicFacts: c.atomicFacts || [],
    }));
    
    sourceAnalysis = {
      keyConcepts,
      suggestedStructure: parsed.suggestedStructure,
    };
  } catch {
    return { error: `Source Analyst failed to parse response: ${String(response.output_text).substring(0, 200)}` };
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
