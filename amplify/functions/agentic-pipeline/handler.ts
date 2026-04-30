import { env } from '$amplify/env/agentic-pipeline';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import { Command } from '@langchain/langgraph';
import type { Schema } from '../../data/resource';
import { DynamoDBSaver } from './checkpointer/saver';
import { buildPipeline } from './graph/pipeline';
import { updateSessionStatus, writeMessage } from './utils/sessionManager';
import { resolveVectorStore, type VectorStoreResolution } from './utils/vectorStore';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

type CompiledGraph = ReturnType<typeof buildPipeline>;
type ThreadConfig = { configurable: { thread_id: string } };

interface StartPipelineArgs {
  sessionId: string;
  topic: string;
  graph: CompiledGraph;
  userId: string;
  courseDescription?: string;
  focusAreas?: string;
  audienceInfo?: string;
  courseId: string;
  assetPaths?: string[];
  parentConceptKey?: string;
  compositeMapId?: string;
}

interface ContinuePipelineArgs {
  sessionId: string;
  userMessage: string;
  graph: CompiledGraph;
}

async function finalizeSession(
  sessionId: string,
  graph: CompiledGraph,
  threadConfig: ThreadConfig,
  vectorStoreId: string | null,
): Promise<string> {
  const snapshot = await graph.getState(threadConfig);
  const hasInterrupts = snapshot.tasks?.some((t: any) => t.interrupts?.length > 0);

  if (hasInterrupts) {
    await updateSessionStatus(sessionId, 'WAITING_FOR_INPUT');
    return JSON.stringify({ sessionId, status: 'WAITING_FOR_INPUT' });
  }

  const result = snapshot.values as any;

  await updateSessionStatus(sessionId, 'COMPLETED', {
    resultMapJson: result.generatedMap ? JSON.stringify(result.generatedMap) : undefined,
    resultValidationJson: result.validationResult ? JSON.stringify(result.validationResult) : undefined,
    vectorStoreId: vectorStoreId ?? undefined,
  });

  return JSON.stringify({ sessionId, status: 'COMPLETED' });
}

async function handleContinue({
  sessionId,
  userMessage,
  graph,
}: ContinuePipelineArgs): Promise<string> {
  const { data: session } = await client.models.AgenticSession.get({ id: sessionId });
  if (!session) return JSON.stringify({ error: 'Session not found' });

  await updateSessionStatus(sessionId, 'RUNNING');

  const threadConfig: ThreadConfig = { configurable: { thread_id: session.threadId } };
  await graph.invoke(new Command({ resume: userMessage }), threadConfig);

  return finalizeSession(sessionId, graph, threadConfig, null);
}

async function handleStart({
  sessionId,
  topic,
  courseDescription,
  focusAreas,
  audienceInfo,
  courseId,
  assetPaths: rawAssetPaths,
  parentConceptKey,
  compositeMapId,
  graph,
  userId,
}: StartPipelineArgs): Promise<string> {
  const assetPaths = (rawAssetPaths ?? []).filter((p) => !!p);

  const { data: session } = await client.models.AgenticSession.get({ id: sessionId });
  
  if (!session) return JSON.stringify({ error: 'Session not found' });

  await client.models.AgenticSession.update({
    id: sessionId,
    courseId,
  } as any);

  const threadConfig: ThreadConfig = { configurable: { thread_id: session.threadId } };

  const resolution: VectorStoreResolution = await resolveVectorStore({
    sessionId,
    assetPaths,
    courseId,
    compositeMapId,
  });

  const vectorStoreId = resolution.kind !== 'none' ? resolution.id : null;

  await graph.invoke(
    {
      userTopic: topic,
      courseDescription: courseDescription ?? '',
      focusAreas: focusAreas ?? '',
      audienceInfo: audienceInfo ?? '',
      assetPaths,
      vectorStoreId,
      sessionId,
      userId,
      parentConceptKey: parentConceptKey ?? null,
      compositeMapId: compositeMapId ?? null,
    },
    threadConfig,
  );

  return finalizeSession(sessionId, graph, threadConfig, vectorStoreId);
}

export const handler = async (event: any): Promise<any> => {
  const args = event.arguments;
  const sessionId = args.sessionId;
  const userId = (event.identity as any)?.claims?.sub ?? '';

  if (!userId) return JSON.stringify({ error: 'Unauthorized: missing user identity' });
  if (!sessionId) return JSON.stringify({ error: 'sessionId is required' });

  const checkpointer = new DynamoDBSaver(env.CHECKPOINT_TABLE_NAME);
  const graph = buildPipeline(checkpointer);

  try {
    if (args.userMessage) {
      return await handleContinue({ sessionId, userMessage: args.userMessage, graph });
    }

    return await handleStart({
      sessionId,
      topic: args.topic,
      courseDescription: args.courseDescription,
      focusAreas: args.focusAreas,
      audienceInfo: args.audienceInfo,
      courseId: args.courseId,
      assetPaths: args.assetPaths,
      parentConceptKey: args.parentConceptKey,
      compositeMapId: args.compositeMapId,
      graph,
      userId,
    });
  } catch (error: any) {
    console.error('[agentic-pipeline] Pipeline error:', error);

    const message = error?.message || 'Unknown error';

    await updateSessionStatus(sessionId || 'unknown', 'ERROR', { statusMessage: message })
      .catch((e: any) => console.error('[agentic-pipeline] Failed to mark session errored:', e));
    await writeMessage(sessionId || 'unknown', 'system', `Pipeline error: ${message}`)
      .catch((e: any) => console.error('[agentic-pipeline] Failed to write error message:', e));

    return JSON.stringify({ error: message });
  }
};
