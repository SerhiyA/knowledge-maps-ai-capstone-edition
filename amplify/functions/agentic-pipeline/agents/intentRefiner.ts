import { writeMessage } from '../../_shared/utils/agenticMessages';
import { parseLlmJson } from '../utils/parseJson';
import { buildIntentRefinerPrompt } from '../prompts/intentRefinerPrompt';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import type { PipelineState, GenerationBrief } from '../graph/state';

export async function intentRefinerNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  const hasUserContext = state.pendingUserMessages.length > 0;
  console.log(`[IntentRefiner] pendingUserMessages=${JSON.stringify(state.pendingUserMessages)}, hasUserContext=${hasUserContext}`);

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
  const response = await aiService.sendPrompt(prompt);

  let parsed: any;
  try {
    parsed = parseLlmJson(response);
  } catch {
    parsed = {
      needsClarification: false,
      brief: {
        confirmedTopic: state.userTopic,
        targetAudience: 'general audience',
        scopeBoundaries: 'Standard coverage of the topic',
        focusQuestion: `What are the key concepts of ${state.userTopic}?`,
        userInstructions: [],
        courseDescription: state.courseDescription || '',
      },
    };
  }

  // Needs clarification AND this is the first run (no prior user context)
  if (parsed.needsClarification && !hasUserContext) {
    await writeMessage(state.sessionId, 'assistant', parsed.question, 'IntentRefiner', true);

    // Don't call interrupt() here — set pendingQuestion and let the waitForInput node handle it
    return {
      pendingQuestion: parsed.question,
      currentAgent: 'IntentRefiner',
    };
  }

  // Force a brief if LLM still asked for clarification despite having context
  if (!parsed.brief) {
    parsed.brief = {
      confirmedTopic: state.pendingUserMessages[state.pendingUserMessages.length - 1] || state.userTopic,
      targetAudience: 'general audience',
      scopeBoundaries: 'Standard coverage of the topic',
      focusQuestion: `What are the key concepts of ${state.userTopic}?`,
      userInstructions: state.pendingUserMessages,
      courseDescription: state.courseDescription || '',
    };
  }

  const brief: GenerationBrief = parsed.brief;

  // If audienceInfo was provided in the form, use it as default
  if (state.audienceInfo && !brief.targetAudience) {
    brief.targetAudience = state.audienceInfo;
  }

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
