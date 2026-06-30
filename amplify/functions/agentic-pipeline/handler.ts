import './bootstrap';
import type { AppSyncIdentityCognito, AppSyncResolverEvent } from 'aws-lambda';
import { Command } from '@langchain/langgraph';
import { getAmplifyDataClient } from '../_shared/amplifyData';
import { updateSessionStatus, writeMessage } from '../_shared/utils/agenticMessages';
import { env } from '$amplify/env/agentic-pipeline';
import { log } from '../_utils/logger';
import { DynamoDBSaver } from './checkpointer/saver';
import { buildPipeline } from './graph/pipeline';
import { buildRevisionPipeline } from './graph/revisionPipeline';
import { resolveVectorStore, type VectorStoreResolution } from './utils/vectorStore';
import { isRagMode, type RagMode } from '../_services/vectorStore';
import { resolveStartRagMode } from './utils/resolveStartRagMode';
import { buildGenerationReport, buildRevisionReport, emitMetricsReport } from './utils/metricsReport';
import { loadTransientMap, loadSavedMap } from './utils/loadCurrentMap';
import { writeStartupProgress } from './utils/startupProgress';

// Production knob: revisions per session cap. Tunable here; consider lifting to env if
// the operator needs to adjust without a redeploy.
const MAX_REVISIONS_PER_SESSION = 10;

type CompiledGraph = ReturnType<typeof buildPipeline>;
type CompiledRevisionGraph = ReturnType<typeof buildRevisionPipeline>;
type AnyCompiledGraph = CompiledGraph | CompiledRevisionGraph;
type ThreadConfig = { configurable: { thread_id: string } };

/**
 * AppSync mutation arguments for both `startAgenticPipeline` and `continueAgenticPipeline`.
 * Each invocation supplies a subset; we discriminate by `userMessage` presence at runtime.
 */
interface AgenticPipelineArgs {
  sessionId: string;
  // Continue payload
  userMessage?: string;
  // Revise payload
  instruction?: string;
  // Start payload
  topic?: string;
  courseDescription?: string;
  focusAreas?: string;
  audienceInfo?: string;
  courseId?: string;
  assetPaths?: string[];
  parentConceptKey?: string;
  compositeMapId?: string;
  // Revise: optional saved-map source. When present, load from rows; when absent, use transient session map.
  mapId?: string;
  // RAG engine selection. Validated server-side; defaults to 'VECTOR'.
  ragMode?: string;
}

type AgenticPipelineEvent = AppSyncResolverEvent<AgenticPipelineArgs>;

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
  /** Raw unvalidated value from the mutation arg; resolved inside handleStart. */
  ragMode?: string;
}

interface ContinuePipelineArgs {
  sessionId: string;
  userMessage: string;
  graph: CompiledGraph;
}

async function finalizeSession(
  sessionId: string,
  graph: AnyCompiledGraph,
  threadConfig: ThreadConfig,
  vectorStoreId: string | null,
  ragMode: RagMode = 'VECTOR',
): Promise<string> {
  const snapshot = await graph.getState(threadConfig);
  // langgraph's snapshot.tasks is loosely typed; we only care whether any task has
  // pending interrupts (the human-in-the-loop pause signal).
  const hasInterrupts = snapshot.tasks?.some((t) => (t.interrupts?.length ?? 0) > 0);

  if (hasInterrupts) {
    await updateSessionStatus(sessionId, 'WAITING_FOR_INPUT');
    return JSON.stringify({ sessionId, status: 'WAITING_FOR_INPUT' });
  }

  const result = snapshot.values as any;

  if (result.error) {
    await updateSessionStatus(sessionId, 'ERROR', { statusMessage: result.error });
    return JSON.stringify({ sessionId, status: 'ERROR', error: result.error });
  }

  // Emit [METRICS-REPORT] so VECTOR and GRAPH cohorts can be compared.
  const nodeCount: number = result.generatedMap?.nodes?.length ?? 0;
  const edgeCount: number = result.generatedMap?.edges?.length ?? 0;

  if (result.userRevisionInstruction != null) {
    emitMetricsReport(
      buildRevisionReport({
        sessionId,
        ragMode,
        nodeCount,
        edgeCount,
        instructionFollowed: result.instructionCompliance?.followed ?? null,
        vectorStoreId,
      }),
    );
  } else {
    emitMetricsReport(
      buildGenerationReport({
        sessionId,
        ragMode,
        nodeCount,
        edgeCount,
        patchAttempts: result.patchAttempts ?? 0,
        architectAttempts: result.architectAttempts ?? 0,
        validationVerdict: result.validationResult?.verdict ?? null,
        vectorStoreId,
      }),
    );
  }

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
  const client = getAmplifyDataClient();
  const { data: session } = await client.models.AgenticSession.get({ id: sessionId });
  if (!session) return JSON.stringify({ error: 'Session not found' });

  await updateSessionStatus(sessionId, 'RUNNING');

  const threadConfig: ThreadConfig = { configurable: { thread_id: session.threadId } };
  await graph.invoke(new Command({ resume: userMessage }), threadConfig);

  const { data: course } = session.courseId
    ? await client.models.Course.get({ id: session.courseId })
    : { data: null };
  const sessionRagMode: RagMode = isRagMode(course?.ragMode) ? (course.ragMode as RagMode) : 'VECTOR';

  return finalizeSession(sessionId, graph, threadConfig, session.vectorStoreId ?? null, sessionRagMode);
}

interface ReviseArgs {
  sessionId: string;
  instruction: string;
  courseId: string;
  mapId?: string;
  parentConceptKey?: string;
  compositeMapId?: string;
}

async function handleRevise({ sessionId, instruction, courseId, mapId, parentConceptKey, compositeMapId }: ReviseArgs): Promise<string> {
  const client = getAmplifyDataClient();
  const { data: session } = await client.models.AgenticSession.get({ id: sessionId });
  if (!session) return JSON.stringify({ error: 'Session not found' });

  const { data: course } = await client.models.Course.get({ id: courseId });

  // Count user-role messages BEFORE writing this one. Reject if accepting this one
  // would exceed the cap. This prevents failed pipeline runs from burning slots.
  const { data: msgs } = await client.models.AgenticMessage.listAgenticMessageBySessionIdAndCreatedAt({
    sessionId,
  });
  const priorUserCount = (msgs ?? []).filter((m: any) => m.role === 'user').length;
  if (priorUserCount + 1 > MAX_REVISIONS_PER_SESSION) {
    await writeMessage(
      sessionId,
      'system',
      `Revision limit reached (${MAX_REVISIONS_PER_SESSION} edits per session). Start a new conversation to continue editing.`,
    );
    await updateSessionStatus(sessionId, 'COMPLETED');
    return JSON.stringify({ sessionId, status: 'REJECTED', error: 'revision_limit' });
  }

  await updateSessionStatus(sessionId, 'RUNNING');
  await writeMessage(sessionId, 'user', instruction);

  const previousMap = mapId
    ? await loadSavedMap(client, mapId)
    : loadTransientMap(session);

  const checkpointer = new DynamoDBSaver(env.CHECKPOINT_TABLE_NAME);
  const graph = buildRevisionPipeline(checkpointer);
  const threadConfig: ThreadConfig = { configurable: { thread_id: `${session.threadId}_rev_${Date.now()}` } };

  const sessionRagMode: RagMode = isRagMode(course?.ragMode) ? (course.ragMode as RagMode) : 'VECTOR';

  await graph.invoke(
    {
      sessionId,
      userId: session.userId ?? 'local',
      previousMap,
      userRevisionInstruction: instruction,
      parentConceptKey: parentConceptKey ?? null,
      compositeMapId: compositeMapId ?? null,
      // Re-seed minimum brief context so userEditPatcher has it.
      generationBrief: null,
      vectorStoreId: session.vectorStoreId ?? null,
      ragMode: sessionRagMode,
      assetPaths: [],
    },
    threadConfig,
  );

  return finalizeSession(sessionId, graph, threadConfig, session.vectorStoreId ?? null, sessionRagMode);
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
  ragMode: rawRagMode,
}: StartPipelineArgs): Promise<string> {
  const assetPaths = (rawAssetPaths ?? []).filter((p) => !!p);

  const client = getAmplifyDataClient();
  const { data: session } = await client.models.AgenticSession.get({ id: sessionId });
  if (!session) return JSON.stringify({ error: 'Session not found' });

  // Resolve ragMode: explicit mutation arg wins (root-create); fall back to the
  // Course record for child/composite maps where the arg is absent but the root
  // run already persisted the correct mode via resolveVectorStore.
  let ragMode: RagMode;
  if (isRagMode(rawRagMode)) {
    ragMode = rawRagMode;
  } else {
    const { data: course } = await client.models.Course.get({ id: courseId });
    ragMode = resolveStartRagMode(rawRagMode, course?.ragMode);
  }

  await client.models.AgenticSession.update({
    id: sessionId,
    courseId,
  } as any);

  // Persist the user's initial topic so it survives a reload (mirrors handleRevise).
  await writeMessage(sessionId, 'user', topic);

  // Backfill steady progress messages BEFORE the slow stages (vector store ingestion
  // can take 10–30s and IntentRefiner doesn't emit its "Analyzing your request..."
  // message until afterwards).
  await writeStartupProgress(sessionId, { hasAssets: assetPaths.length > 0 });

  const threadConfig: ThreadConfig = { configurable: { thread_id: session.threadId } };

  const resolution: VectorStoreResolution = await resolveVectorStore({
    sessionId,
    assetPaths,
    courseId,
    compositeMapId,
    ragMode,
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
      ragMode,
      sessionId,
      userId,
      parentConceptKey: parentConceptKey ?? null,
      compositeMapId: compositeMapId ?? null,
    },
    threadConfig,
  );

  return finalizeSession(sessionId, graph, threadConfig, vectorStoreId, ragMode);
}

function extractCognitoSub(identity: AgenticPipelineEvent['identity']): string {
  // Mutations are gated by `allow.authenticated()` in the schema, so identity should be Cognito.
  // Other identity types don't carry `claims.sub`; treat anything else as missing identity.
  if (identity && 'claims' in identity) {
    const claims = (identity as AppSyncIdentityCognito).claims as { sub?: string };
    return claims?.sub ?? '';
  }
  return '';
}

export const handler = async (event: AgenticPipelineEvent): Promise<string> => {
  const { sessionId } = event.arguments;
  const userId = extractCognitoSub(event.identity);

  if (!userId) return JSON.stringify({ error: 'Unauthorized: missing user identity' });
  if (!sessionId) return JSON.stringify({ error: 'sessionId is required' });

  const args = event.arguments;

  const checkpointer = new DynamoDBSaver(env.CHECKPOINT_TABLE_NAME);
  const graph = buildPipeline(checkpointer);

  try {
    if (args.userMessage) {
      return await handleContinue({ sessionId, userMessage: args.userMessage, graph });
    }

    if (args.instruction) {
      return await handleRevise({
        sessionId,
        instruction: args.instruction,
        courseId: args.courseId ?? '',
        mapId: args.mapId,
        parentConceptKey: args.parentConceptKey,
        compositeMapId: args.compositeMapId,
      });
    }

    if (!args.topic) return JSON.stringify({ error: 'topic is required for start' });
    if (!args.courseId) return JSON.stringify({ error: 'courseId is required for start' });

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
      ragMode: args.ragMode,
      graph,
      userId,
    });
  } catch (error: any) {
    log.error('[agentic-pipeline] Pipeline error:', error);

    const message = error?.message || 'Unknown error';

    await updateSessionStatus(sessionId || 'unknown', 'ERROR', { statusMessage: message })
      .catch((e: any) => log.error('[agentic-pipeline] Failed to mark session errored:', e));
    await writeMessage(sessionId || 'unknown', 'system', `Pipeline error: ${message}`)
      .catch((e: any) => log.error('[agentic-pipeline] Failed to write error message:', e));

    return JSON.stringify({ error: message });
  }
};
