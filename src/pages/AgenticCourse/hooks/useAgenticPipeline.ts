import { useState, useEffect, useCallback, useRef } from 'react';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../../amplify/data/resource';
import type { TAgenticMessage } from '@/types/amplifyDataSchema';

const client = generateClient<Schema>();

type SessionStatus = 'idle' | 'running' | 'waiting_for_input' | 'completed' | 'error';

interface AgenticPipelineState {
  sessionId: string | null;
  status: SessionStatus;
  messages: TAgenticMessage[];
  resultMapJson: string | null;
  resultValidationJson: string | null;
  vectorStoreId: string | null;
  error: string | null;
}

export function useAgenticPipeline() {
  const [state, setState] = useState<AgenticPipelineState>({
    sessionId: null,
    status: 'idle',
    messages: [],
    resultMapJson: null,
    resultValidationJson: null,
    vectorStoreId: null,
    error: null,
  });

  const [attachedFiles, setAttachedFiles] = useState<File[]>([]);
  const [uploadedAssetPaths, setUploadedAssetPaths] = useState<string[]>([]);

  const attachFile = useCallback((file: File) => {
    setAttachedFiles((prev) => [...prev, file]);
  }, []);

  const removeFile = useCallback((index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const messageSubRef = useRef<{ unsubscribe: () => void } | null>(null);
  const sessionSubRef = useRef<{ unsubscribe: () => void } | null>(null);

  const subscribeToSession = useCallback((sessionId: string) => {
    sessionSubRef.current?.unsubscribe();

    const sub = (client.models.AgenticSession as any).onUpdate({
      filter: { id: { eq: sessionId } },
    }).subscribe({
      next: (session: any) => {
        const status = session.status?.toLowerCase() as SessionStatus;

        setState((prev) => ({
          ...prev,
          status,
          resultMapJson: session.resultMapJson ?? prev.resultMapJson,
          resultValidationJson: session.resultValidationJson ?? prev.resultValidationJson,
          vectorStoreId: session.vectorStoreId ?? prev.vectorStoreId,
          error: session.statusMessage ?? prev.error,
        }));
      },
      error: (err: any) => {
        console.error('Session subscription error:', err);
      },
    });

    sessionSubRef.current = sub;
  }, []);

  const subscribeToMessages = useCallback((sessionId: string) => {
    messageSubRef.current?.unsubscribe();

    const sub = (client.models.AgenticMessage as any).onCreate({
      filter: { sessionId: { eq: sessionId } },
    }).subscribe({
      next: (message: any) => {
        setState((prev) => {
          if (prev.messages.some((m) => m.id === message.id)) return prev;
          return {
            ...prev,
            messages: [...prev.messages, message as TAgenticMessage],
          };
        });
      },
      error: (err: any) => {
        console.error('Message subscription error:', err);
      },
    });

    messageSubRef.current = sub;
  }, []);

  const startPipeline = useCallback(async (opts: {
    topic: string;
    courseDescription?: string;
    focusAreas?: string;
    audienceInfo?: string;
    courseId: string;
    preUploadedAssetPaths?: string[];
    parentConceptKey?: string;
    compositeMapId?: string;
  }) => {
    setState((prev) => ({
      ...prev,
      status: 'running',
      messages: [],
      resultMapJson: null,
      resultValidationJson: null,
      error: null,
    }));

    try {
      const { data } = await client.models.AgenticSession.create({
        threadId: `thread_${Date.now()}`,
        status: 'RUNNING',
        userId: 'local',
      } as any);

      if (!data) throw new Error('Failed to create session');

      const sessionId = (data as any).id;
      setState((prev) => ({ ...prev, sessionId }));

      subscribeToMessages(sessionId);
      subscribeToSession(sessionId);

      setState((prev) => ({
        ...prev,
        messages: [{
          id: `local-${Date.now()}`,
          sessionId,
          role: 'user',
          content: opts.topic,
          agentName: null,
          isInterrupt: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as TAgenticMessage],
      }));

      // Use pre-uploaded paths (from modal) or upload attached files
      const assetPaths: string[] = opts.preUploadedAssetPaths || [];
      if (assetPaths.length === 0 && attachedFiles.length > 0) {
        const { uploadData } = await import('aws-amplify/storage');
        for (const file of attachedFiles) {
          const result = await uploadData({
            path: `course-assets/${sessionId}/${file.name}`,
            data: file,
          }).result;
          assetPaths.push(result.path);
        }
      }

      await (client.mutations as any).startAgenticPipeline({
        sessionId,
        topic: opts.topic,
        courseDescription: opts.courseDescription || null,
        focusAreas: opts.focusAreas || null,
        audienceInfo: opts.audienceInfo || null,
        courseId: opts.courseId || null,
        assetPaths: assetPaths.length > 0 ? assetPaths : null,
        parentConceptKey: opts.parentConceptKey || null,
        compositeMapId: opts.compositeMapId || null,
      });

      setAttachedFiles([]);
      setUploadedAssetPaths(assetPaths);

    } catch (err: any) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: err.message || 'Failed to start pipeline',
      }));
    }
  }, [subscribeToMessages, subscribeToSession, attachedFiles]);

  const continuePipeline = useCallback(async (userMessage: string) => {
    if (!state.sessionId) return;

    setState((prev) => ({
      ...prev,
      status: 'running',
      messages: [...prev.messages, {
        id: `local-${Date.now()}`,
        sessionId: state.sessionId!,
        role: 'user',
        content: userMessage,
        agentName: null,
        isInterrupt: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as TAgenticMessage],
    }));

    try {
      await (client.mutations as any).continueAgenticPipeline({
        sessionId: state.sessionId,
        userMessage,
      });

    } catch (err: any) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: err.message || 'Failed to continue pipeline',
      }));
    }
  }, [state.sessionId]);

  const addLocalMessage = useCallback((role: 'user' | 'assistant' | 'system', content: string, agentName?: string) => {
    setState((prev) => ({
      ...prev,
      messages: [...prev.messages, {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        sessionId: prev.sessionId || '',
        role,
        content,
        agentName: agentName || null,
        isInterrupt: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as TAgenticMessage],
    }));
  }, []);

  const reset = useCallback(() => {
    messageSubRef.current?.unsubscribe();
    sessionSubRef.current?.unsubscribe();
    messageSubRef.current = null;
    sessionSubRef.current = null;
    setState({
      sessionId: null,
      status: 'idle',
      messages: [],
      resultMapJson: null,
      resultValidationJson: null,
      vectorStoreId: null,
      error: null,
    });
    setAttachedFiles([]);
    setUploadedAssetPaths([]);
  }, []);

  useEffect(() => {
    return () => {
      messageSubRef.current?.unsubscribe();
      sessionSubRef.current?.unsubscribe();
    };
  }, []);

  return {
    ...state,
    startPipeline,
    continuePipeline,
    addLocalMessage,
    subscribeToMessages,
    reset,
    attachedFiles,
    attachFile,
    removeFile,
    assetPaths: uploadedAssetPaths,
    isLoading: state.status === 'running',
    isWaitingForInput: state.status === 'waiting_for_input',
    isCompleted: state.status === 'completed',
  };
}
