const INTENT_REFINER_PROMPT = `You are an Intent Refiner for a concept map generation system.

Your job: convert the user's raw topic request into a structured generation brief.

User's topic: {topic}
Course description: {courseDescription}
Focus areas / topics to cover: {focusAreas}
Target audience: {audienceInfo}
{pendingMessagesSection}

Analyze the request and determine if it is clear enough to generate a concept map.

IF THE TOPIC IS AMBIGUOUS (e.g., "architecture" could mean software architecture, building architecture, etc.),
or IF THE SCOPE IS TOO BROAD (e.g., "science"), or IF CRITICAL CONTEXT IS MISSING:
  Respond with EXACTLY this JSON:
  {
    "needsClarification": true,
    "question": "Your specific question to the user"
  }

IF THE TOPIC IS CLEAR ENOUGH:
  Respond with EXACTLY this JSON:
  {
    "needsClarification": false,
    "brief": {
      "confirmedTopic": "The confirmed topic name",
      "targetAudience": "e.g., beginner university students",
      "scopeBoundaries": "What is included and excluded",
      "focusQuestion": "What are the foundational concepts a beginner needs to understand X?",
      "userInstructions": ["any specific user requests"],
      "courseDescription": "the course context"
    }
  }

Respond ONLY with valid JSON. No markdown, no explanation.`;

const INTENT_REFINER_WITH_CONTEXT_PROMPT = `You are an Intent Refiner for a concept map generation system.

Your job: convert the user's topic request into a structured generation brief.

User's original topic: {topic}
Course description: {courseDescription}
Focus areas / topics to cover: {focusAreas}
Target audience: {audienceInfo}

The user provided additional context:
{pendingMessagesSection}

Based on the original topic AND the additional context, produce a structured brief.
Do NOT ask for more clarification. Use your best judgment with the information provided.

Respond with EXACTLY this JSON:
{
  "needsClarification": false,
  "brief": {
    "confirmedTopic": "The confirmed topic name",
    "targetAudience": "e.g., beginner university students",
    "scopeBoundaries": "What is included and excluded",
    "focusQuestion": "What are the foundational concepts a beginner needs to understand X?",
    "userInstructions": ["any specific user requests"],
    "courseDescription": "the course context"
  }
}

Respond ONLY with valid JSON. No markdown, no explanation.`;

export function buildIntentRefinerPrompt({
  userTopic,
  courseDescription,
  focusAreas,
  audienceInfo,
  pendingUserMessages,
}: {
  userTopic: string;
  courseDescription?: string;
  focusAreas?: string;
  audienceInfo?: string;
  pendingUserMessages: string[];
}): string {
  const hasUserContext = pendingUserMessages.length > 0;
  const promptTemplate = hasUserContext ? INTENT_REFINER_WITH_CONTEXT_PROMPT : INTENT_REFINER_PROMPT;
  const pendingSection = pendingUserMessages.map((m) => `- ${m}`).join('\n');

  return promptTemplate
    .replace('{topic}', userTopic)
    .replace('{courseDescription}', courseDescription || 'Not specified')
    .replace('{focusAreas}', focusAreas || 'Not specified')
    .replace('{audienceInfo}', audienceInfo || 'Not specified')
    .replace('{pendingMessagesSection}', pendingSection);
}

