import { generateClient } from 'aws-amplify/data';
import { getUrl, uploadData } from 'aws-amplify/storage';
import type { Schema } from '../../../amplify/data/resource';
import { fetchAllPaginatedData } from '@/utils/fetchAllPaginatedData';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';
import type {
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

type AmplifyClient = ReturnType<typeof generateClient<Schema>>;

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
    return fetchAllPaginatedData(this.client, 'CompositeMap', {
      filter: { courseId: { eq: courseId } },
    });
  }

  async getMapByConcept(compositeMapId: string, conceptKey: string): Promise<LoadedMap | null> {
    const maps = await fetchAllPaginatedData(this.client, 'Map', {
      filter: {
        and: [
          { compositeMapId: { eq: compositeMapId } },
          { conceptKey: { eq: conceptKey } },
        ],
      },
      selectionSet: ['nodes.*', 'edges.*', 'id', 'conceptKey', 'compositeMapId', 'status'],
    });
    const map = maps[0] as any;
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
    const rootMaps = await fetchAllPaginatedData(this.client, 'Map', {
      filter: {
        and: [
          { compositeMapId: { eq: compositeMapId } },
          { conceptKey: { eq: rootConceptKey } },
        ],
      },
      selectionSet: ['nodes.*', 'id'],
    });
    if (!rootMaps[0]) return [];
    return ((rootMaps[0] as any).nodes || []).map((n: any) => n.label);
  }

  async getArticleForConcept(compositeMapId: string, conceptKey: string): Promise<LoadedArticle | null> {
    const articles = await fetchAllPaginatedData(this.client, 'Article', {
      filter: {
        and: [
          { compositeMapId: { eq: compositeMapId } },
          { conceptKey: { eq: conceptKey } },
        ],
      },
    });
    const article = articles[0] as any;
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
    const assets = await fetchAllPaginatedData(this.client, 'CourseAsset', {
      filter: {
        and: [
          { courseId: { eq: courseId } },
          { name: { eq: fileName } },
        ],
      },
    });
    return (assets[0] as CourseAsset | undefined) ?? null;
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
      } as any).catch((err: any) => console.warn('Failed to link session to course:', err));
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

    const parentNodes = await fetchAllPaginatedData(this.client, 'Node', {
      filter: {
        and: [
          { compositeMapId: { eq: compositeMapId } },
          { conceptKey: { eq: parentNodeConceptKey } },
        ],
      },
    });
    const parentNode = parentNodes[0] as any;
    if (parentNode?.id) {
      await this.client.models.Node.update({ id: parentNode.id, childMapStatus: 'READY' } as any);
    }

    return { courseId: '', compositeMapId, mapId };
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
