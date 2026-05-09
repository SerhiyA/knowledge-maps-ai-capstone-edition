import './bootstrap';
import { getAmplifyDataClient } from '../_shared/amplifyData';
import { updateSessionStatus, writeMessage } from '../_shared/utils/agenticMessages';
import { generateAgenticArticleCore } from '../_shared/utils/generateAgenticArticle';
import { classifyArticleRefinementIntent } from '../_shared/utils/classifyArticleRefinementIntent';

export const handler = async (event: any): Promise<any> => {
  const { courseId, compositeMapId, nodeId, nodeConceptKey, sessionId, refinementInstructions } = event.arguments;
  const isRefinement = !!refinementInstructions;

  // For refinements: first classify the user's intent. If they're declining
  // (e.g., "no", "this is fine"), skip the heavy regeneration and just acknowledge.
  if (isRefinement) {
    const intent = await classifyArticleRefinementIntent({
      instruction: refinementInstructions,
      articleLabel: nodeConceptKey,
    });
    if (intent === 'decline') {
      if (sessionId) {
        await writeMessage(
          sessionId,
          'assistant',
          `Got it — keeping the article as-is.`,
          'ArticleGenerator',
        );
        await updateSessionStatus(sessionId, 'COMPLETED').catch(() => {});
      }
      return JSON.stringify({ success: true, declined: true });
    }
  }

  const result = await generateAgenticArticleCore({
    courseId,
    compositeMapId,
    nodeId,
    nodeConceptKey,
    sessionId,
    refinementInstructions,
    client: getAmplifyDataClient(),
    onProgress: async (message) => {
      await writeMessage(sessionId, 'assistant', message, 'ArticleGenerator');
    },
  });

  if (result.success) {
    const nodeLabel = result.nodeLabel || nodeConceptKey;
    await writeMessage(
      sessionId,
      'assistant',
      isRefinement
        ? `Article for "${nodeLabel}" updated. Anything else?`
        : `Article for "${nodeLabel}" is ready. Would you like to adjust anything?`,
      'ArticleGenerator',
    );
    // Flip the session to COMPLETED so the frontend re-enables the chat input + stops the spinner.
    if (sessionId) {
      await updateSessionStatus(sessionId, 'COMPLETED').catch(() => {});
    }
    return JSON.stringify({ success: true, articleId: result.articleId });
  }

  if (sessionId) {
    await writeMessage(sessionId, 'system', `Failed to generate article: ${result.error}`, 'ArticleGenerator').catch(() => {});
    await updateSessionStatus(sessionId, 'ERROR', { statusMessage: result.error ?? undefined }).catch(() => {});
  }
  return JSON.stringify({ success: false, error: result.error });
};
