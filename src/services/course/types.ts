export interface CourseAsset {
  id: string;
  courseId?: string;
  name: string;
  url: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GeneratedNode {
  id: number;
  label: string;
  description: string;
}

export interface GeneratedEdge {
  from: number;
  to: number;
  label: string;
}

export interface SaveResult {
  courseId: string;
  compositeMapId: string;
  mapId: string;
}

export interface SaveRootMapInput {
  courseId: string;
  nodes: GeneratedNode[];
  edges: GeneratedEdge[];
  sessionId?: string | null;
  assetPaths?: string[];
}

export interface SaveChildMapInput {
  compositeMapId: string;
  parentNodeConceptKey: string;
  nodes: GeneratedNode[];
  edges: GeneratedEdge[];
}

export interface CreateCourseInput {
  name: string;
  description?: string;
  focusAreas?: string;
  audienceInfo?: string;
  authorId: string;
}

export interface LoadedMapNode {
  id: string;
  conceptKey: string;
  label: string;
  description: string;
  articleStatus: string;
  childMapStatus: string;
  mapId: string;
  compositeMapId: string;
}

export interface LoadedMapEdge {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface LoadedMap {
  mapId: string;
  compositeMapId: string;
  conceptKey: string;
  nodes: LoadedMapNode[];
  edges: LoadedMapEdge[];
}

export interface SourceCitation {
  fileName: string;
  pageNumber?: number;
  quote: string;
}

export interface LoadedArticle {
  content: string;
  citations: SourceCitation[];
}

export interface ApplyRevisionInput {
  mapId: string;
  compositeMapId: string;
  /** Revised nodes from the LLM — numeric ids, labels, descriptions. */
  nodes: Array<{ id: number; label: string; description: string }>;
  /** Revised edges from the LLM — from/to numeric ids, label. */
  edges: Array<{ from: number; to: number; label: string }>;
}

export interface RevisionPreview {
  addedNodes: number;
  removedNodes: number;
  addedEdges: number;
  removedEdges: number;
  articlesToDelete: number;
}
