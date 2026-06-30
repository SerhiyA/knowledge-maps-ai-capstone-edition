import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../amplify/data/resource';
import type { TAgenticMessage } from '@/types/amplifyDataSchema';
import { Logger } from '@/utils/client-logger';
import type {
  ContinueMapGenerationInput,
  CreateSessionInput,
  GenerateAllArticlesInput,
  GenerateArticleInput,
  ReviseMapInput,
  SessionStatus,
  SessionUpdate,
  StartMapGenerationInput,
} from './types';

const log = new Logger('AgenticPipelineService');

type AmplifyClient = ReturnType<typeof generateClient<Schema>>;

export class AgenticPipelineService {
  constructor(private client: AmplifyClient = generateClient<Schema>()) {}

  async createSession(input: CreateSessionInput): Promise<string> {
    const now = new Date().toISOString();

    const { data } = await this.client.models.AgenticSession.create({
      threadId: input.threadId,
      status: 'RUNNING',
      userId: input.userId,
      courseId: input.courseId,
      parentConceptKey: input.parentConceptKey ?? null,
      compositeMapId: input.compositeMapId ?? null,
      createdAt: now,
      updatedAt: now,
    } as any);

    const sessionId = (data as any)?.id;

    if (!sessionId) throw new Error('Failed to create agentic session');

    return sessionId;
  }

  observeSessionStatus(
    sessionId: string,
    onUpdate: (update: SessionUpdate) => void,
  ): { unsubscribe: () => void } {

    const sub = (this.client.models.AgenticSession as any)
      .onUpdate({ filter: { id: { eq: sessionId } } })
      .subscribe({
        next: (session: any) => {
          onUpdate({
            status: (session.status?.toLowerCase() ?? 'idle') as SessionStatus,
            resultMapJson: session.resultMapJson ?? null,
            resultValidationJson: session.resultValidationJson ?? null,
            vectorStoreId: session.vectorStoreId ?? null,
            statusMessage: session.statusMessage ?? null,
          });
        },
        error: (err: any) => {
          log.error('session subscription error:', err);
        },
      });

    return { unsubscribe: () => sub.unsubscribe() };
  }

  observeMessages(
    sessionId: string,
    onMessage: (message: TAgenticMessage) => void,
  ): { unsubscribe: () => void } {

    const sub = (this.client.models.AgenticMessage as any)
      .onCreate({ filter: { sessionId: { eq: sessionId } } })
      .subscribe({
        next: (message: any) => onMessage(message as TAgenticMessage),
        error: (err: any) => {
          log.error('message subscription error:', err);
        },
      });

      return { unsubscribe: () => sub.unsubscribe() };
  }

  async getSession(sessionId: string): Promise<{
    sessionId: string;
    status: SessionStatus;
    resultMapJson: string | null;
    resultValidationJson: string | null;
    vectorStoreId: string | null;
  } | null> {
    const { data } = await this.client.models.AgenticSession.get({ id: sessionId });
    if (!data) return null;
    const session = data as any;
    return {
      sessionId: session.id,
      status: (session.status?.toLowerCase() ?? 'idle') as SessionStatus,
      resultMapJson: session.resultMapJson ?? null,
      resultValidationJson: session.resultValidationJson ?? null,
      vectorStoreId: session.vectorStoreId ?? null,
    };
  }

  async listSessionMessages(sessionId: string): Promise<TAgenticMessage[]> {
    const { data } = await (this.client.models.AgenticMessage as any).listAgenticMessageBySessionIdAndCreatedAt({
      sessionId,
    });
    return ((data ?? []) as TAgenticMessage[]).slice().sort((a, b) => {
      const ta = (a as any).createdAt ?? '';
      const tb = (b as any).createdAt ?? '';
      return ta < tb ? -1 : ta > tb ? 1 : 0;
    });
  }

  async startMapGeneration(input: StartMapGenerationInput) {
    return (this.client.mutations as any).startAgenticPipeline({
      sessionId: input.sessionId,
      topic: input.topic,
      courseDescription: input.courseDescription ?? null,
      focusAreas: input.focusAreas ?? null,
      audienceInfo: input.audienceInfo ?? null,
      courseId: input.courseId ?? null,
      assetPaths: input.assetPaths && input.assetPaths.length > 0 ? input.assetPaths : null,
      parentConceptKey: input.parentConceptKey ?? null,
      compositeMapId: input.compositeMapId ?? null,
      ragMode: input.ragMode ?? null,
    });
  }

  async continueMapGeneration(input: ContinueMapGenerationInput) {
    return (this.client.mutations as any).continueAgenticPipeline({
      sessionId: input.sessionId,
      userMessage: input.userMessage,
    });
  }

  async generateArticle(input: GenerateArticleInput) {
    return (this.client.mutations as any).generateAgenticArticle({
      courseId: input.courseId,
      compositeMapId: input.compositeMapId,
      nodeId: input.nodeId,
      nodeConceptKey: input.nodeConceptKey,
      sessionId: input.sessionId,
      refinementInstructions: input.refinementInstructions,
    });
  }

  async generateAllArticles(input: GenerateAllArticlesInput) {
    return (this.client.mutations as any).generateAllArticles({
      courseId: input.courseId,
      compositeMapId: input.compositeMapId,
      mapId: input.mapId,
      sessionId: input.sessionId,
      mode: input.mode,
    });
  }

  async reviseMap(input: ReviseMapInput) {
    return (this.client.mutations as any).reviseAgenticMap({
      sessionId: input.sessionId,
      courseId: input.courseId,
      instruction: input.instruction,
      mapId: input.mapId ?? null,
      parentConceptKey: input.parentConceptKey ?? null,
      compositeMapId: input.compositeMapId ?? null,
    });
  }

  async findActiveSessionForCourse(
    courseId: string,
    parentConceptKey?: string | null,
  ): Promise<{
    sessionId: string;
    status: SessionStatus;
    resultMapJson: string | null;
    resultValidationJson: string | null;
    vectorStoreId: string | null;
  } | null> {
    const { data } = await (this.client.models.AgenticSession as any).listAgenticSessionByCourseId({ courseId });
    const sessions = (data ?? []) as Array<{
      id: string;
      status: string;
      consumed?: boolean | null;
      parentConceptKey?: string | null;
      createdAt: string;
      resultMapJson?: string | null;
      resultValidationJson?: string | null;
      vectorStoreId?: string | null;
    }>;

    // Reattach to anything that isn't ERROR and isn't yet consumed (saved/applied/discarded).
    // Includes COMPLETED sessions whose result is still pending user action.
    //
    // Also disambiguate by `parentConceptKey` so a root-map URL never attaches to a
    // child-map session (and vice versa) — without this, the apply-revision flow could
    // overwrite the root map with an unsaved child map's content. See `useSessionReattach`.
    const targetParentKey = parentConceptKey ?? null;
    const active = sessions
      .filter((s) => s.status !== 'ERROR' && !s.consumed)
      .filter((s) => (s.parentConceptKey ?? null) === targetParentKey)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    const head = active[0];
    if (!head) return null;
    return {
      sessionId: head.id,
      status: head.status.toLowerCase() as SessionStatus,
      resultMapJson: head.resultMapJson ?? null,
      resultValidationJson: head.resultValidationJson ?? null,
      vectorStoreId: head.vectorStoreId ?? null,
    };
  }

  async markSessionConsumed(sessionId: string): Promise<void> {
    await (this.client.models.AgenticSession as any).update({
      id: sessionId,
      consumed: true,
      updatedAt: new Date().toISOString(),
    });
  }
}

export const agenticPipelineService = new AgenticPipelineService();

export default AgenticPipelineService;
