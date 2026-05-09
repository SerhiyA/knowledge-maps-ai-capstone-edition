import { generateClient } from 'aws-amplify/data';
import { getUrl, remove, uploadData } from 'aws-amplify/storage';
import type { Schema } from '../../../amplify/data/resource';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';
import { Logger } from '@/utils/client-logger';
import type {
  ApplyRevisionInput,
  CourseAsset,
  CreateCourseInput,
  GeneratedEdge,
  GeneratedNode,
  LoadedArticle,
  LoadedMap,
  LoadedMapNode,
  SaveChildMapInput,
  SaveResult,
  SaveRootMapInput,
  SourceCitation,
} from './types';

const log = new Logger('CourseService');

type AmplifyClient = ReturnType<typeof generateClient<Schema>>;

// ─── Pure planning types & function ────────────────────────────────────────

interface RevisionPlan {
  removedNodeKeys: string[];
  addedNodeKeys: string[];
  removedEdgeDbIds: string[];
  addedEdges: Array<{ fromKey: string; toKey: string; label: string }>;
  removedNodeDbIdByKey: Map<string, string>;
  addedNodeByKey: Map<string, { label: string; description: string }>;
}

export function computeRevisionPlan(
  oldNodes: Array<{ id: string; conceptKey: string }>,
  oldEdges: Array<{ id: string; from: string; to: string }>,
  newNodes: Array<{ id: number; label: string; description: string }>,
  newEdges: Array<{ from: number; to: number; label: string }>,
): RevisionPlan {
  const oldKeyToDbId = new Map<string, string>();
  for (const n of oldNodes) oldKeyToDbId.set(n.conceptKey, n.id);

  const newKeyToNode = new Map<string, { label: string; description: string }>();
  const intIdToKey = new Map<number, string>();
  for (const n of newNodes) {
    const k = nodeLabelToConceptKey(n.label);
    newKeyToNode.set(k, { label: n.label, description: n.description });
    intIdToKey.set(n.id, k);
  }

  const oldKeys = new Set(oldKeyToDbId.keys());
  const newKeys = new Set(newKeyToNode.keys());

  const removedNodeKeys = [...oldKeys].filter((k) => !newKeys.has(k));
  const addedNodeKeys = [...newKeys].filter((k) => !oldKeys.has(k));

  const removedNodeDbIdByKey = new Map<string, string>();
  for (const k of removedNodeKeys) removedNodeDbIdByKey.set(k, oldKeyToDbId.get(k)!);

  const addedNodeByKey = new Map<string, { label: string; description: string }>();
  for (const k of addedNodeKeys) addedNodeByKey.set(k, newKeyToNode.get(k)!);

  // Edge tuples by (fromKey, toKey).
  const newEdgeTuples = new Set<string>();
  for (const e of newEdges) {
    const fromKey = intIdToKey.get(e.from);
    const toKey = intIdToKey.get(e.to);
    if (!fromKey || !toKey) continue;
    newEdgeTuples.add(`${fromKey}::${toKey}`);
  }

  const oldTupleToDbId = new Map<string, string>();
  for (const e of oldEdges) {
    if (!e.from || !e.to) continue;
    oldTupleToDbId.set(`${e.from}::${e.to}`, e.id);
  }

  const removedEdgeDbIds: string[] = [];
  for (const [tuple, dbId] of oldTupleToDbId) {
    if (!newEdgeTuples.has(tuple)) removedEdgeDbIds.push(dbId);
  }

  const addedEdges: Array<{ fromKey: string; toKey: string; label: string }> = [];
  for (const e of newEdges) {
    const fromKey = intIdToKey.get(e.from);
    const toKey = intIdToKey.get(e.to);
    if (!fromKey || !toKey) continue;
    if (oldTupleToDbId.has(`${fromKey}::${toKey}`)) continue;
    addedEdges.push({ fromKey, toKey, label: e.label });
  }

  return {
    removedNodeKeys,
    addedNodeKeys,
    removedEdgeDbIds,
    addedEdges,
    removedNodeDbIdByKey,
    addedNodeByKey,
  };
}

export class CourseService {
  constructor(private client: AmplifyClient = generateClient<Schema>()) {}

  // ─── Reads ─────────────────────────────────────────────────────────

  async getCourse(id: string) {
    const { data } = await this.client.models.Course.get({ id });
    return data;
  }

  async listCoursesForAuthor(userId: string) {
    const { data } = await this.client.models.Course.list({
      filter: { authors: { contains: userId } },
    } as any);
    return data ?? [];
  }

  async listCompositeMapsForCourse(courseId: string) {
    const { data } = await this.client.models.CompositeMap.listCompositeMapByCourseId({ courseId });
    return data ?? [];
  }

  async getMapByConcept(compositeMapId: string, conceptKey: string): Promise<LoadedMap | null> {
    const { data } = await this.client.models.Map.listMapByCompositeMapIdAndConceptKey(
      { compositeMapId, conceptKey: { eq: conceptKey } },
      { selectionSet: ['nodes.*', 'edges.*', 'id', 'conceptKey', 'compositeMapId', 'status'] } as any,
    );
    const map = (data as any)?.[0];
    if (!map) return null;
    return {
      mapId: map.id,
      compositeMapId: map.compositeMapId,
      conceptKey: map.conceptKey,
      nodes: (map.nodes || []).map(toLoadedMapNode),
      edges: (map.edges || []).map((e: any) => ({
        id: e.id,
        from: e.from,
        to: e.to,
        label: e.label,
      })),
    };
  }

  async getRootNodeLabels(compositeMapId: string, rootConceptKey: string): Promise<string[]> {
    const { data } = await this.client.models.Map.listMapByCompositeMapIdAndConceptKey(
      { compositeMapId, conceptKey: { eq: rootConceptKey } },
      { selectionSet: ['nodes.*', 'id'] } as any,
    );
    const rootMap = (data as any)?.[0];
    if (!rootMap) return [];
    return (rootMap.nodes || []).map((n: any) => n.label);
  }

  async getArticleForConcept(compositeMapId: string, conceptKey: string): Promise<LoadedArticle | null> {
    const { data } = await this.client.models.Article.listArticleByCompositeMapIdAndConceptKey({
      compositeMapId,
      conceptKey: { eq: conceptKey },
    });
    const article = (data as any)?.[0];
    if (!article?.content) return null;
    let citations: SourceCitation[] = [];
    if (article.sourceCitationsJson) {
      try {
        const parsed = JSON.parse(article.sourceCitationsJson);
        if (Array.isArray(parsed)) citations = parsed;
      } catch {
        // ignore parse errors — treat as no citations
      }
    }
    return { content: article.content, citations };
  }

  async getCourseAssetByName(courseId: string, fileName: string): Promise<CourseAsset | null> {
    const { data } = await this.client.models.CourseAsset.listCourseAssetByCourseIdAndName({
      courseId,
      name: { eq: fileName },
    });
    return ((data as any)?.[0] as CourseAsset | undefined) ?? null;
  }

  async listCourseAssets(courseId: string): Promise<CourseAsset[]> {
    const { data } = await this.client.models.CourseAsset.listCourseAssetByCourseIdAndName({
      courseId,
    } as any);
    return ((data as any) ?? []) as CourseAsset[];
  }

  async getPresignedAssetUrl(s3Path: string): Promise<string> {
    const result = await getUrl({ path: s3Path });
    return result.url.toString();
  }

  // ─── Writes ────────────────────────────────────────────────────────

  async createCourse(input: CreateCourseInput) {
    const now = new Date().toISOString();
    const { data } = await this.client.models.Course.create({
      name: input.name,
      description: input.description || '',
      focusAreas: input.focusAreas || '',
      audienceInfo: input.audienceInfo || '',
      authors: [input.authorId],
      createdAt: now,
      updatedAt: now,
    } as any);
    if (!data) throw new Error('Failed to create course');
    return data;
  }

  async uploadAssets(courseId: string, files: File[]): Promise<string[]> {
    const paths: string[] = [];
    for (const file of files) {
      const result = await uploadData({
        path: `course-assets/${courseId}/${file.name}`,
        data: file,
      }).result;
      paths.push(result.path);
    }
    return paths;
  }

  async saveRootMap(input: SaveRootMapInput): Promise<SaveResult> {
    const { courseId, nodes, edges, sessionId, assetPaths } = input;
    const now = new Date().toISOString();

    const course = await this.getCourse(courseId);
    if (!course) throw new Error('Course not found');
    const courseName = (course as any).name || 'Untitled';
    const description = (course as any).description || '';

    const incomingSet = new Set(edges.map((e) => e.to));
    const rootNode = nodes.find((n) => !incomingSet.has(n.id)) || nodes[0];
    const rootConceptKey = nodeLabelToConceptKey(rootNode?.label || courseName);

    const { data: compositeMapData } = await this.client.models.CompositeMap.create({
      courseId,
      name: courseName,
      description,
      rootMapConceptKey: rootConceptKey,
      status: 'READY',
      createdAt: now,
      updatedAt: now,
    });
    const compositeMap = compositeMapData as any;
    if (!compositeMap) throw new Error('Failed to create composite map');

    const mapId = `${compositeMap.id}-root`;
    await this.client.models.Map.create({
      id: mapId,
      conceptKey: rootConceptKey,
      compositeMapId: compositeMap.id,
      status: 'READY',
      createdAt: now,
      updatedAt: now,
    } as any);

    await this.writeNodesAndEdges(mapId, compositeMap.id, nodes, edges);

    if (assetPaths && assetPaths.length > 0) {
      for (const path of assetPaths) {
        const fileName = path.split('/').pop() || 'document';
        await this.client.models.CourseAsset.create({
          courseId,
          name: fileName,
          url: path,
          createdAt: now,
          updatedAt: now,
        } as any);
      }
    }

    if (sessionId) {
      await this.client.models.AgenticSession.update({
        id: sessionId,
        courseId,
      } as any).catch((err: any) => log.warn('Failed to link session to course:', err));
    }

    return { courseId, compositeMapId: compositeMap.id, mapId };
  }

  async saveChildMap(input: SaveChildMapInput): Promise<SaveResult> {
    const { compositeMapId, parentNodeConceptKey, nodes, edges } = input;
    const now = new Date().toISOString();
    const mapId = `${compositeMapId}-${parentNodeConceptKey}`;

    await this.client.models.Map.create({
      id: mapId,
      conceptKey: parentNodeConceptKey,
      compositeMapId,
      status: 'READY',
      createdAt: now,
      updatedAt: now,
    } as any);

    await this.writeNodesAndEdges(mapId, compositeMapId, nodes, edges);

    const { data: parentNodes } = await this.client.models.Node.listNodeByCompositeMapIdAndConceptKey({
      compositeMapId,
      conceptKey: { eq: parentNodeConceptKey },
    });
    const parentNode = (parentNodes as any)?.[0];
    if (parentNode?.id) {
      await this.client.models.Node.update({ id: parentNode.id, childMapStatus: 'READY' } as any);
    }

    return { courseId: '', compositeMapId, mapId };
  }

  async applyRevision(input: ApplyRevisionInput): Promise<{ deletedArticles: number; addedNodes: number; removedNodes: number }> {
    const { mapId, compositeMapId, nodes: newNodes, edges: newEdges } = input;
    const now = new Date().toISOString();

    const { oldNodes, oldEdges } = await this.loadCurrentMapState(mapId);
    const plan = computeRevisionPlan(oldNodes, oldEdges, newNodes, newEdges);
    const deletedArticles = await this.executeRevisionPlan(plan, { mapId, compositeMapId, now });

    return {
      deletedArticles,
      addedNodes: plan.addedNodeKeys.length,
      removedNodes: plan.removedNodeKeys.length,
    };
  }

  private async loadCurrentMapState(mapId: string): Promise<{ oldNodes: any[]; oldEdges: any[] }> {
    const oldNodes: any[] = [];
    let nextToken: string | null | undefined;
    do {
      const page = await this.client.models.Node.listNodeByMapId({ mapId }, { nextToken } as any);
      oldNodes.push(...((page as any).data ?? []));
      nextToken = (page as any).nextToken;
    } while (nextToken);
    const { data: mapWithEdges } = await this.client.models.Map.get(
      { id: mapId },
      { selectionSet: ['edges.*', 'id'] } as any,
    );
    return { oldNodes, oldEdges: (mapWithEdges as any)?.edges ?? [] };
  }

  private async executeRevisionPlan(
    plan: RevisionPlan,
    ctx: { mapId: string; compositeMapId: string; now: string },
  ): Promise<number> {
    let deletedArticles = 0;

    // 1. Removals: cascade-delete articles, then nodes.
    for (const k of plan.removedNodeKeys) {
      const { data: arts } = await this.client.models.Article.listArticleByCompositeMapIdAndConceptKey({
        compositeMapId: ctx.compositeMapId,
        conceptKey: { eq: k },
      });
      for (const a of (arts ?? []) as any[]) {
        await this.client.models.Article.delete({ id: a.id });
        deletedArticles++;
      }
      const dbId = plan.removedNodeDbIdByKey.get(k);
      if (dbId) await this.client.models.Node.delete({ id: dbId });
    }

    // 2. Additions: insert nodes.
    for (const k of plan.addedNodeKeys) {
      const n = plan.addedNodeByKey.get(k)!;
      await this.client.models.Node.create({
        mapId: ctx.mapId,
        compositeMapId: ctx.compositeMapId,
        conceptKey: k,
        label: n.label,
        description: n.description,
        articleStatus: 'EMPTY',
        childMapStatus: 'EMPTY',
        createdAt: ctx.now,
        updatedAt: ctx.now,
      } as any);
    }

    // 3. Edge removals.
    for (const dbId of plan.removedEdgeDbIds) {
      await this.client.models.Edge.delete({ id: dbId });
    }

    // 4. Edge additions.
    for (const e of plan.addedEdges) {
      await this.client.models.Edge.create({
        mapId: ctx.mapId,
        compositeMapId: ctx.compositeMapId,
        from: e.fromKey,
        to: e.toKey,
        label: e.label,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      } as any);
    }

    return deletedArticles;
  }

  // ─── Deletes (cascade) ─────────────────────────────────────────────

  /**
   * Delete a CompositeMap and every row that hangs off it: child Maps, all Nodes
   * (via the composite GSI), all Edges (Edge has no GSI, so we walk per-Map via
   * the `edges.*` selectionSet), and all Articles.
   */
  async deleteCompositeMap(compositeMapId: string): Promise<void> {
    const { data: maps } = await this.client.models.Map.listMapByCompositeMapIdAndConceptKey({ compositeMapId });
    const mapList = (maps ?? []) as any[];

    // Edges first — each map exposes its edges via the hasMany relation.
    for (const map of mapList) {
      const { data: full } = await this.client.models.Map.get(
        { id: map.id },
        { selectionSet: ['edges.*', 'id'] } as any,
      );
      const edges = (full as any)?.edges ?? [];
      for (const edge of edges) {
        await this.client.models.Edge.delete({ id: edge.id });
      }
    }

    // Nodes via the composite GSI (paginated — child maps push us past one page).
    let nextToken: string | null | undefined;
    do {
      const page: any = await this.client.models.Node.listNodeByCompositeMapIdAndConceptKey(
        { compositeMapId },
        { nextToken } as any,
      );
      for (const node of (page.data ?? [])) {
        await this.client.models.Node.delete({ id: node.id });
      }
      nextToken = page.nextToken;
    } while (nextToken);

    // Articles via the composite GSI (paginated for the same reason).
    nextToken = undefined;
    do {
      const page: any = await this.client.models.Article.listArticleByCompositeMapIdAndConceptKey(
        { compositeMapId },
        { nextToken } as any,
      );
      for (const article of (page.data ?? [])) {
        await this.client.models.Article.delete({ id: article.id });
      }
      nextToken = page.nextToken;
    } while (nextToken);

    // Map rows themselves.
    for (const map of mapList) {
      await this.client.models.Map.delete({ id: map.id });
    }

    await this.client.models.CompositeMap.delete({ id: compositeMapId });
  }

  /**
   * Delete a Course and everything that hangs off it: composite maps (via
   * deleteCompositeMap cascade), course assets (DDB rows + S3 objects),
   * and any agentic sessions/messages still linked to the course.
   * Best-effort on the secondary cleanups — failures are logged, not raised,
   * so the user can always remove a stuck course.
   */
  async deleteCourse(courseId: string): Promise<void> {
    const { data: composites } = await this.client.models.CompositeMap.listCompositeMapByCourseId({ courseId });
    for (const cm of ((composites ?? []) as any[])) {
      try {
        await this.deleteCompositeMap(cm.id);
      } catch (err) {
        log.warn(`Failed to cascade-delete composite map ${cm.id}:`, err);
      }
    }

    const assets = await this.listCourseAssets(courseId);
    for (const asset of assets) {
      if (asset.url) {
        try {
          await remove({ path: asset.url });
        } catch (err) {
          log.warn(`Failed to remove asset from storage (${asset.url}):`, err);
        }
      }
      try {
        await this.client.models.CourseAsset.delete({ id: asset.id });
      } catch (err) {
        log.warn(`Failed to delete CourseAsset row ${asset.id}:`, err);
      }
    }

    const { data: sessions } = await this.client.models.AgenticSession.listAgenticSessionByCourseId({ courseId });
    for (const sess of ((sessions ?? []) as any[])) {
      let nextToken: string | null | undefined;
      do {
        const page: any = await this.client.models.AgenticMessage.listAgenticMessageBySessionIdAndCreatedAt(
          { sessionId: sess.id },
          { nextToken } as any,
        );
        for (const msg of (page.data ?? [])) {
          await this.client.models.AgenticMessage.delete({ id: msg.id }).catch((err: any) =>
            log.warn(`Failed to delete AgenticMessage ${msg.id}:`, err),
          );
        }
        nextToken = page.nextToken;
      } while (nextToken);

      await this.client.models.AgenticSession.delete({ id: sess.id }).catch((err: any) =>
        log.warn(`Failed to delete AgenticSession ${sess.id}:`, err),
      );
    }

    await this.client.models.Course.delete({ id: courseId });
  }

  // ─── Subscriptions ─────────────────────────────────────────────────

  observeMapNodes(
    compositeMapId: string,
    mapId: string,
    onUpdate: (nodes: LoadedMapNode[]) => void,
  ): { unsubscribe: () => void } {
    const sub = (this.client.models.Node as any)
      .observeQuery({
        filter: {
          and: [
            { compositeMapId: { eq: compositeMapId } },
            { mapId: { eq: mapId } },
          ],
        },
      })
      .subscribe({
        next: ({ items }: any) => {
          if (!items) return;
          onUpdate(items.map(toLoadedMapNode));
        },
      });
    return { unsubscribe: () => sub.unsubscribe() };
  }

  // ─── Internal helpers ──────────────────────────────────────────────

  private async writeNodesAndEdges(
    mapId: string,
    compositeMapId: string,
    nodes: GeneratedNode[],
    edges: GeneratedEdge[],
  ) {
    const now = new Date().toISOString();
    const idToConceptKey = new Map(nodes.map((n) => [n.id, nodeLabelToConceptKey(n.label)]));

    for (const node of nodes) {
      await this.client.models.Node.create({
        conceptKey: idToConceptKey.get(node.id),
        label: node.label,
        description: node.description || '',
        mapId,
        compositeMapId,
        articleStatus: 'EMPTY',
        childMapStatus: 'EMPTY',
        createdAt: now,
        updatedAt: now,
      } as any);
    }

    for (const edge of edges) {
      const from = idToConceptKey.get(edge.from);
      const to = idToConceptKey.get(edge.to);
      if (!from || !to) continue;
      await this.client.models.Edge.create({
        from,
        to,
        label: edge.label,
        mapId,
        compositeMapId,
        createdAt: now,
        updatedAt: now,
      } as any);
    }
  }
}

function toLoadedMapNode(n: any): LoadedMapNode {
  return {
    id: n.id,
    conceptKey: n.conceptKey,
    label: n.label,
    description: n.description || '',
    articleStatus: n.articleStatus || 'EMPTY',
    childMapStatus: n.childMapStatus || 'EMPTY',
    mapId: n.mapId,
    compositeMapId: n.compositeMapId,
  };
}

export const courseService = new CourseService();

export default CourseService;
