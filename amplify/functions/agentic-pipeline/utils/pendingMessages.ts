import { env } from '$amplify/env/agentic-pipeline';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import type { Schema } from '../../../data/resource';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

export async function fetchPendingUserMessages(sessionId: string, afterTimestamp: string): Promise<string[]> {
  const { data: messages } = await client.models.AgenticMessage.listAgenticMessageBySessionIdAndCreatedAt({
    sessionId,
    createdAt: { gt: afterTimestamp },
  }, {
    filter: { role: { eq: 'user' } },
  });

  return (messages || []).map((m) => m.content);
}
