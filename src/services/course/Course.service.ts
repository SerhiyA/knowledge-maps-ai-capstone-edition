import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../amplify/data/resource';
import { fetchAllPaginatedData } from '../../utils/fetchAllPaginatedData';
import { nodeLabelToConceptKey } from '../../utils/nodeLabelToConceptKey';
import type { ICourseAsset } from './types';

const client = generateClient<Schema>();

interface GeneratedNode {
  id: number;
  label: string;
  description: string;
}

interface GeneratedEdge {
  from: number;
  to: number;
  label: string;
}

export class CourseService {
  async getCourseAssetByName(courseId: string, fileName: string): Promise<ICourseAsset | null> {
    const assets = await fetchAllPaginatedData(client, 'CourseAsset', {
      filter: {
        and: [
          { courseId: { eq: courseId } },
          { name: { eq: fileName } },
        ],
      },
    });

    return (assets[0] as ICourseAsset | undefined) ?? null;
  }

  async saveChildMap({
    compositeMapId,
    parentNodeConceptKey,
    nodes,
    edges,
  }: {
    compositeMapId: string;
    parentNodeConceptKey: string;
    nodes: GeneratedNode[];
    edges: GeneratedEdge[];
  }): Promise<{ mapId: string }> {
    const now = new Date().toISOString();
    const mapId = `${compositeMapId}-${parentNodeConceptKey}`;

    await client.models.Map.create({
      id: mapId,
      conceptKey: parentNodeConceptKey,
      compositeMapId,
      status: 'READY',
      createdAt: now,
      updatedAt: now,
    } as any);

    const idToConceptKey = new Map(nodes.map((node) => [node.id, nodeLabelToConceptKey(node.label)]));

    for (const node of nodes) {
      await client.models.Node.create({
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

      await client.models.Edge.create({
        from,
        to,
        label: edge.label,
        mapId,
        compositeMapId,
        createdAt: now,
        updatedAt: now,
      } as any);
    }

    const parentNodes = await fetchAllPaginatedData(client, 'Node', {
      filter: {
        and: [
          { compositeMapId: { eq: compositeMapId } },
          { conceptKey: { eq: parentNodeConceptKey } },
        ],
      },
    });

    const parentNode = parentNodes[0] as any;
    if (parentNode?.id) {
      await client.models.Node.update({ id: parentNode.id, childMapStatus: 'READY' } as any);
    }

    return { mapId };
  }
}

export default CourseService;
