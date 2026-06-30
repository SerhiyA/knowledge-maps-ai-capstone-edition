export type SessionStatus = 'idle' | 'running' | 'waiting_for_input' | 'completed' | 'error';

export interface SessionUpdate {
  status: SessionStatus;
  resultMapJson: string | null;
  resultValidationJson: string | null;
  vectorStoreId: string | null;
  statusMessage: string | null;
}

export interface CreateSessionInput {
  threadId: string;
  userId: string;
  courseId?: string;
  // Null/omitted → root-map session. Set → child-map session bound to that concept.
  // Stored on the row so reattach can disambiguate child sessions from the parent course's root session.
  parentConceptKey?: string | null;
  compositeMapId?: string | null;
}

export interface StartMapGenerationInput {
  sessionId: string;
  topic: string;
  courseDescription?: string | null;
  focusAreas?: string | null;
  audienceInfo?: string | null;
  courseId?: string | null;
  assetPaths?: string[] | null;
  parentConceptKey?: string | null;
  compositeMapId?: string | null;
  ragMode?: 'VECTOR' | 'GRAPH' | null;
}

export interface ContinueMapGenerationInput {
  sessionId: string;
  userMessage: string;
}

export interface GenerateArticleInput {
  courseId: string;
  compositeMapId: string;
  nodeId: string;
  nodeConceptKey: string;
  sessionId: string;
  refinementInstructions?: string;
}

export interface GenerateAllArticlesInput {
  courseId: string;
  compositeMapId: string;
  mapId: string;
  sessionId: string;
  mode: 'skip' | 'overwrite';
}

export interface ReviseMapInput {
  sessionId: string;
  courseId: string;
  instruction: string;
  mapId?: string | null;
  parentConceptKey?: string | null;
  compositeMapId?: string | null;
}

export type RevisionStrategy = 'patch' | 'regenerate';
