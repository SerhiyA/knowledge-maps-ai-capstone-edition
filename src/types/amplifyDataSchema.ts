import type { Schema } from '../../amplify/data/resource';

export type TCourse = Schema['Course']['type'];
export type TCourseAsset = Schema['CourseAsset']['type'];
export type TCompositeMap = Schema['CompositeMap']['type'];
export type TMap = Schema['Map']['type'];
export type TNode = Schema['Node']['type'];
export type TEdge = Schema['Edge']['type'];
export type TArticle = Schema['Article']['type'];
export type TAgenticSession = Schema['AgenticSession']['type'];
export type TAgenticMessage = Schema['AgenticMessage']['type'];
export type TNodePayload = Partial<TNode>;
export type TFetchedMap = TMap & { nodes?: TNode[]; edges?: TEdge[] };
