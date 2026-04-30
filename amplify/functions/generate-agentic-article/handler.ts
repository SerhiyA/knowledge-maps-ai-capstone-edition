import { env } from '$amplify/env/generate-agentic-article';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import type { Schema } from '../../data/resource';
import { generateAgenticArticleCore } from '../_shared/utils/generateAgenticArticle';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

async function writeMessage(
  sessionId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  agentName?: string,
) {
  const now = new Date().toISOString();
  await client.models.AgenticMessage.create({
    sessionId,
    role,
    content,
    agentName: agentName ?? null,
    isInterrupt: false,
    createdAt: now,
    updatedAt: now,
  });
}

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
    client,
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
  } else {
    if (sessionId) {
      await writeMessage(sessionId, 'system', `Failed to generate article: ${result.error}`, 'ArticleGenerator').catch(() => {});
    }
    return JSON.stringify({ success: false, error: result.error });
  }
};
