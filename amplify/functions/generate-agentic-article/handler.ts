import './bootstrap';
import { getAmplifyDataClient } from '../_shared/amplifyData';
import { writeMessage } from '../_shared/utils/agenticMessages';
import { generateAgenticArticleCore } from '../_shared/utils/generateAgenticArticle';

export const handler = async (event: any): Promise<any> => {
  const { courseId, compositeMapId, nodeId, nodeConceptKey, sessionId, refinementInstructions } = event.arguments;
  const isRefinement = !!refinementInstructions;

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
    return JSON.stringify({ success: true, articleId: result.articleId });
  }

  if (sessionId) {
    await writeMessage(sessionId, 'system', `Failed to generate article: ${result.error}`, 'ArticleGenerator').catch(() => {});
  }
  return JSON.stringify({ success: false, error: result.error });
};
