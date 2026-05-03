import { writeMessage } from '../../_shared/utils/agenticMessages';
import { parseLlmJson } from '../utils/parseJson';
import { buildIntentRefinerPrompt } from '../prompts/intentRefinerPrompt';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import type { PipelineState, GenerationBrief } from '../graph/state';

interface RefinerLlmResponse {
  needsClarification?: boolean;
  question?: string;
  brief?: GenerationBrief;
}

function buildFallbackBrief(state: typeof PipelineState.State): GenerationBrief {
  const lastUserMessage = state.pendingUserMessages[state.pendingUserMessages.length - 1];
  const confirmedTopic = lastUserMessage || state.userTopic;
  return {
    confirmedTopic,
    targetAudience: state.audienceInfo || 'general audience',
    scopeBoundaries: 'Standard coverage of the topic',
    focusQuestion: `What are the key concepts of ${state.userTopic}?`,
    userInstructions: state.pendingUserMessages,
    courseDescription: state.courseDescription || '',
  };
}

export async function intentRefinerNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  const hasUserContext = state.pendingUserMessages.length > 0;

  if (!hasUserContext) {
    await writeMessage(state.sessionId, 'assistant', 'Analyzing your request...', 'IntentRefiner');
  }

  const prompt = buildIntentRefinerPrompt({
    userTopic: state.userTopic,
    courseDescription: state.courseDescription,
    focusAreas: state.focusAreas,
    audienceInfo: state.audienceInfo,
    pendingUserMessages: state.pendingUserMessages,
  });

  const aiService = getAgenticAiService(AgenticModels.intentRefiner);

  let parsed: RefinerLlmResponse;
  try {
    parsed = (await aiService.sendPrompt(prompt) ?? {}) as RefinerLlmResponse;
    // sendPrompt may already return parsed JSON when the GPT path runs structured output;
    // run parseLlmJson defensively in case it's still raw text from a non-structured path.
    if (typeof parsed === 'string') parsed = parseLlmJson(parsed) as RefinerLlmResponse;
  } catch {
    parsed = {};
  }

  // Needs clarification AND this is the first run (no prior user context).
  if (parsed.needsClarification && parsed.question && !hasUserContext) {
    await writeMessage(state.sessionId, 'assistant', parsed.question, 'IntentRefiner', true);
    // Don't call interrupt() here — set pendingQuestion and let waitForInput handle it.
    return {
      pendingQuestion: parsed.question,
      currentAgent: 'IntentRefiner',
    };
  }

  // Use the LLM's brief if it produced one; otherwise synthesize a sensible default.
  // Both the parse-failure path and the LLM-still-asking-for-clarification path land here.
  const brief: GenerationBrief = parsed.brief ?? buildFallbackBrief(state);

  await writeMessage(
    state.sessionId,
    'assistant',
    `Brief ready: "${brief.confirmedTopic}" for ${brief.targetAudience}`,
    'IntentRefiner',
  );

  return {
    generationBrief: brief,
    pendingQuestion: null,
    currentAgent: 'IntentRefiner',
    pendingUserMessages: [],
  };
}
