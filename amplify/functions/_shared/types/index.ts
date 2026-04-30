import type { Schema } from '../../../data/resource';

export type TDataStatus = Schema['DataStatus']['type'];

export const DATA_STATUS: Record<string, TDataStatus> = {
  EMPTY: 'EMPTY',
  GENERATING: 'GENERATING',
  READY: 'READY',
  ERROR: 'ERROR',
} as const;

export type TLegacyNode = {
  id: number | string;
  label: string;
  description: string;
};

export type TLegacyEdge = {
  from: number;
  to: number;
  label: string;
};

export type TNodePayload = Omit<Schema['Node']['type'], 'map' | 'id'>;
export type TEdgePayload = Omit<Schema['Edge']['type'], 'map' | 'id'>;
export type TNode = Schema['Node']['type'];
export type TEdge = Schema['Edge']['type'];
export type TMap = Schema['Map']['type'];
export type TCompositeMap = Schema['CompositeMap']['type'];
export type TArticle = Schema['Article']['type'];
export type TCourseAsset = Schema['CourseAsset']['type'];
