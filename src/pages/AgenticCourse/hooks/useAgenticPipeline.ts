import { useState, useEffect, useCallback, useRef } from 'react';
import { agenticPipelineService } from '@/services/agenticPipeline';
import type { SessionStatus } from '@/services/agenticPipeline';
import type { TAgenticMessage } from '@/types/amplifyDataSchema';

interface AgenticPipelineState {
  sessionId: string | null;
  status: SessionStatus;
  messages: TAgenticMessage[];
  resultMapJson: string | null;
  resultValidationJson: string | null;
  vectorStoreId: string | null;
  error: string | null;
}

const INITIAL_STATE: AgenticPipelineState = {
  sessionId: null,
  status: 'idle',
  messages: [],
  resultMapJson: null,
  resultValidationJson: null,
  vectorStoreId: null,
  error: null,
};

function buildLocalMessage(
  sessionId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  agentName: string | null = null,
): TAgenticMessage {
  const now = new Date().toISOString();
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    sessionId,
    role,
    content,
    agentName,
    isInterrupt: false,
    createdAt: now,
    updatedAt: now,
  } as TAgenticMessage;
}

interface StartPipelineOptions {
  topic: string;
  courseDescription?: string;
  focusAreas?: string;
  audienceInfo?: string;
  courseId: string;
  assetPaths?: string[];
  parentConceptKey?: string;
  compositeMapId?: string;
  ragMode?: 'VECTOR' | 'GRAPH';
}

export interface StartNewCourseInput {
  courseId: string;
  topic: string;
  courseDescription: string;
  focusAreas: string;
  audienceInfo: string;
  assetPaths?: string[];
  ragMode?: 'VECTOR' | 'GRAPH';
}

export interface StartChildMapInput {
  courseId: string;
  topic: string;
  courseDescription: string;
  parentConceptKey: string;
  compositeMapId: string;
}

export interface StartFreeFormChatInput {
  courseId: string;
  topic: string;
  parentConceptKey?: string;
  compositeMapId?: string;
}

export function useAgenticPipeline() {
  const [state, setState] = useState<AgenticPipelineState>(INITIAL_STATE);
  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);

  const messageSubRef = useRef<{ unsubscribe: () => void } | null>(null);
  const sessionSubRef = useRef<{ unsubscribe: () => void } | null>(null);

  const attachFile = useCallback((file: File) => {
    setAttachedFiles((prev) => [...prev, file]);
  }, []);

  const removeFile = useCallback((index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const attachToSession = useCallback(async (sessionId: string) => {
    sessionSubRef.current?.unsubscribe();
    messageSubRef.current?.unsubscribe();

    // Hydrate React state from server before live subscriptions kick in.
    // Subscriptions later in this function will catch any updates that arrive between
    // the hydration fetches and the subscription start; the messages handler de-dupes by id.
    const [session, msgs] = await Promise.all([
      agenticPipelineService.getSession(sessionId),
      agenticPipelineService.listSessionMessages(sessionId),
    ]);

    setState((prev) => {
      // Preserve local optimistic user messages whose persisted twin hasn't arrived in `msgs` yet.
      const serverUserContents = new Set(
        (msgs as any[]).filter((m) => m.role === 'user').map((m) => m.content),
      );
      const preservedLocal = prev.messages.filter((m) =>
        m.id.startsWith('local-')
        && !(m.role === 'user' && serverUserContents.has(m.content)),
      );
      return {
        ...prev,
        sessionId,
        // If we just kicked off a pipeline we are already 'running' locally; don't let a freshly
        // fetched 'idle' status from the DB overwrite that until the lambda flips it to RUNNING.
        status: prev.status === 'running' ? 'running' : (session?.status ?? prev.status),
        messages: [...msgs, ...preservedLocal],
        resultMapJson: session?.resultMapJson ?? prev.resultMapJson,
        resultValidationJson: session?.resultValidationJson ?? prev.resultValidationJson,
        vectorStoreId: session?.vectorStoreId ?? prev.vectorStoreId,
      };
    });

    sessionSubRef.current = agenticPipelineService.observeSessionStatus(sessionId, (update) => {
      setState((prev) => ({
        ...prev,
        status: update.status,
        resultMapJson: update.resultMapJson ?? prev.resultMapJson,
        resultValidationJson: update.resultValidationJson ?? prev.resultValidationJson,
        vectorStoreId: update.vectorStoreId ?? prev.vectorStoreId,
        error: update.statusMessage ?? prev.error,
      }));
    });

    messageSubRef.current = agenticPipelineService.observeMessages(sessionId, (message) => {
      setState((prev) => {
        if (prev.messages.some((m) => m.id === message.id)) return prev;
        // When the persisted user message arrives, drop the optimistic `local-` copy
        // we appended in startPipelineRaw / reviseMap so the same content isn't shown twice.
        const filtered = message.role === 'user'
          ? prev.messages.filter((m) => !(m.id.startsWith('local-') && m.role === 'user' && m.content === message.content))
          : prev.messages;
        return { ...prev, messages: [...filtered, message] };
      });
    });
  }, []);

  const startPipelineRaw = useCallback(async (opts: StartPipelineOptions) => {
    // Optimistically append the user message so the chat updates immediately. The
    // backend writes its own server copy; observeMessages drops the local one when
    // the persisted message arrives.
    const optimisticUser = buildLocalMessage('', 'user', opts.topic);
    setState((prev) => ({
      ...prev,
      status: 'running',
      messages: [optimisticUser],
      resultMapJson: null,
      resultValidationJson: null,
      error: null,
    }));

    try {
      const sessionId = await agenticPipelineService.createSession({
        threadId: `thread_${Date.now()}`,
        userId: 'local',
        courseId: opts.courseId,
        parentConceptKey: opts.parentConceptKey ?? null,
        compositeMapId: opts.compositeMapId ?? null,
      });

      setState((prev) => ({
        ...prev,
        sessionId,
      }));

      attachToSession(sessionId);

      await agenticPipelineService.startMapGeneration({
        sessionId,
        topic: opts.topic,
        courseDescription: opts.courseDescription ?? null,
        focusAreas: opts.focusAreas ?? null,
        audienceInfo: opts.audienceInfo ?? null,
        courseId: opts.courseId,
        assetPaths: opts.assetPaths ?? null,
        parentConceptKey: opts.parentConceptKey ?? null,
        compositeMapId: opts.compositeMapId ?? null,
        ragMode: opts.ragMode ?? null,
      });

      setAttachedFiles([]);
    } catch (err: any) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: err.message || 'Failed to start pipeline',
      }));
    }
  }, [attachToSession]);

  const continuePipeline = useCallback(async (userMessage: string) => {
    setState((prev) => {
      if (!prev.sessionId) return prev;
      return {
        ...prev,
        status: 'running',
        messages: [...prev.messages, buildLocalMessage(prev.sessionId, 'user', userMessage)],
      };
    });

    try {
      const sessionId = stateRef.current.sessionId;
      if (!sessionId) return;
      await agenticPipelineService.continueMapGeneration({ sessionId, userMessage });
    } catch (err: any) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: err.message || 'Failed to continue pipeline',
      }));
    }
  }, []);

  const reviseMap = useCallback(async (input: {
    courseId: string;
    instruction: string;
    mapId?: string;
    parentConceptKey?: string;
    compositeMapId?: string;
    sessionIdOverride?: string;
  }) => {
    // Prefer the explicit override (Story B passes the freshly-created session id from
    // useMapRevisionSession, before stateRef has caught up with the just-attached session).
    // Fall back to stateRef for Story A (where sessionId has been stable for many renders).
    const sessionId = input.sessionIdOverride ?? stateRef.current.sessionId;
    if (!sessionId) return;

    setState((prev) => ({
      ...prev,
      sessionId,
      status: 'running',
      messages: [...prev.messages, buildLocalMessage(sessionId, 'user', input.instruction)],
    }));

    try {
      await agenticPipelineService.reviseMap({
        sessionId,
        courseId: input.courseId,
        instruction: input.instruction,
        mapId: input.mapId,
        parentConceptKey: input.parentConceptKey,
        compositeMapId: input.compositeMapId,
      });
    } catch (err: any) {
      setState((prev) => ({ ...prev, status: 'error', error: err.message || 'Failed to revise map' }));
    }
  }, []);

  const addLocalMessage = useCallback(
    (role: 'user' | 'assistant' | 'system', content: string, agentName?: string) => {
      setState((prev) => ({
        ...prev,
        messages: [...prev.messages, buildLocalMessage(prev.sessionId || '', role, content, agentName ?? null)],
      }));
    },
    [],
  );

  const reset = useCallback(() => {
    const sessionId = stateRef.current.sessionId;
    messageSubRef.current?.unsubscribe();
    sessionSubRef.current?.unsubscribe();
    messageSubRef.current = null;
    sessionSubRef.current = null;
    setState(INITIAL_STATE);
    setAttachedFiles([]);
    if (sessionId) {
      agenticPipelineService.markSessionConsumed(sessionId).catch(() => {});
    }
  }, []);

  /**
   * Mark the current session as consumed because its transient result was persisted
   * (e.g. user clicked "Save root map"). Drops session/draft state so the workspace
   * stops treating the in-memory result as an unsaved revision, while preserving the
   * message history so the user can still scroll the generation log.
   *
   * Distinct from `reset()`, which is a full wipe (used by the "New" button and the
   * apply-revision flow where chat-clear is desired).
   */
  const consumeForSave = useCallback(() => {
    const sessionId = stateRef.current.sessionId;
    messageSubRef.current?.unsubscribe();
    sessionSubRef.current?.unsubscribe();
    messageSubRef.current = null;
    sessionSubRef.current = null;
    setState((prev) => ({
      ...prev,
      sessionId: null,
      status: 'idle',
      resultMapJson: null,
      resultValidationJson: null,
    }));
    if (sessionId) {
      agenticPipelineService.markSessionConsumed(sessionId).catch(() => {});
    }
  }, []);

  // Keep a ref of the latest state so async callbacks can read sessionId without
  // re-creating the callback (the alternative is re-binding continuePipeline on every render).
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    return () => {
      messageSubRef.current?.unsubscribe();
      sessionSubRef.current?.unsubscribe();
    };
  }, []);

  const startNewCourse = useCallback((input: StartNewCourseInput) => startPipelineRaw({
    courseId: input.courseId,
    topic: input.topic,
    courseDescription: input.courseDescription,
    focusAreas: input.focusAreas,
    audienceInfo: input.audienceInfo,
    assetPaths: input.assetPaths,
    ragMode: input.ragMode,
  }), [startPipelineRaw]);

  const startChildMap = useCallback((input: StartChildMapInput) => startPipelineRaw({
    courseId: input.courseId,
    topic: input.topic,
    courseDescription: input.courseDescription,
    parentConceptKey: input.parentConceptKey,
    compositeMapId: input.compositeMapId,
  }), [startPipelineRaw]);

  const startFreeFormChat = useCallback((input: StartFreeFormChatInput) => startPipelineRaw({
    courseId: input.courseId,
    topic: input.topic,
    parentConceptKey: input.parentConceptKey,
    compositeMapId: input.compositeMapId,
  }), [startPipelineRaw]);

  return {
    ...state,
    attachedFiles,
    attachFile,
    removeFile,
    startNewCourse,
    startChildMap,
    startFreeFormChat,
    continuePipeline,
    reviseMap,
    addLocalMessage,
    attachToSession,
    reset,
    consumeForSave,
  };
}
