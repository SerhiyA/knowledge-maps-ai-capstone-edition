import { env } from '$amplify/env/agentic-pipeline';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import type { Schema } from '../../../data/resource';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

export async function writeMessage(
  sessionId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  agentName?: string,
  isInterrupt = false,
) {
  const now = new Date().toISOString();
  await client.models.AgenticMessage.create({
    sessionId,
    role,
    content,
    agentName: agentName ?? null,
    isInterrupt,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateSessionStatus(
  sessionId: string,
  status: 'RUNNING' | 'WAITING_FOR_INPUT' | 'COMPLETED' | 'ERROR',
  extra?: { statusMessage?: string; resultMapJson?: string; resultValidationJson?: string; vectorStoreId?: string },
) {
  await client.models.AgenticSession.update({
    id: sessionId,
    status,
    ...extra,
  });
}
