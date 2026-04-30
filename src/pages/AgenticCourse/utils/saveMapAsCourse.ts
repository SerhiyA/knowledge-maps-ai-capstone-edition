import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../../amplify/data/resource';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';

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

interface SaveResult {
  courseId: string;
  compositeMapId: string;
  mapId: string;
}

interface SaveOptions {
  courseId: string;
  nodes: GeneratedNode[];
  edges: GeneratedEdge[];
  sessionId?: string | null;
  assetPaths?: string[];
}

export async function saveMapAsCourse(opts: SaveOptions): Promise<SaveResult> {
  const { courseId, nodes, edges, sessionId, assetPaths } = opts;
  const now = new Date().toISOString();

  // Course already exists (created by the modal). Read it to get the name.
  const { data: courseData } = await client.models.Course.get({ id: courseId });
  const course = courseData as any;
  if (!course) throw new Error('Course not found');
  const topic = course.name || 'Untitled';

  // Find root concept key — root is the node with no incoming edges
  const incomingSet = new Set(edges.map((e) => e.to));
  const rootNode = nodes.find((n) => !incomingSet.has(n.id)) || nodes[0];
  const rootConceptKey = nodeLabelToConceptKey(rootNode?.label || topic);

  // 3. Create CompositeMap
  const { data: compositeMapData } = await client.models.CompositeMap.create({
    courseId,
    name: topic,
    description: course.description || '',
    rootMapConceptKey: rootConceptKey,
    status: 'READY',
    createdAt: now,
    updatedAt: now,
  });
  const compositeMap = compositeMapData as any;
  if (!compositeMap) throw new Error('Failed to create composite map');

  // 4. Create Map
  const { data: map } = await client.models.Map.create({
    id: `${compositeMap.id}-root`,
    conceptKey: rootConceptKey,
    compositeMapId: compositeMap.id,
    status: 'READY',
    createdAt: now,
    updatedAt: now,
  } as any);
  if (!map) throw new Error('Failed to create map');

  const mapId = (map as any).id;

  // 5. Build id->conceptKey mapping
  const idToConceptKey = new Map(
    nodes.map((n) => [n.id, nodeLabelToConceptKey(n.label)])
  );

  // 6. Save Nodes
  for (const node of nodes) {
    const conceptKey = idToConceptKey.get(node.id)!;
    await client.models.Node.create({
      conceptKey,
      label: node.label,
      description: node.description || '',
      mapId,
      compositeMapId: compositeMap.id,
      articleStatus: 'EMPTY',
      childMapStatus: 'EMPTY',
      createdAt: now,
      updatedAt: now,
    } as any);
  }

  // 7. Save Edges
  for (const edge of edges) {
    const fromKey = idToConceptKey.get(edge.from);
    const toKey = idToConceptKey.get(edge.to);
    if (!fromKey || !toKey) continue;

    await client.models.Edge.create({
      from: fromKey,
      to: toKey,
      label: edge.label,
      mapId,
      compositeMapId: compositeMap.id,
      createdAt: now,
      updatedAt: now,
    } as any);
  }

  // 8. Create CourseAsset records for uploaded files
  if (assetPaths && assetPaths.length > 0) {
    for (const path of assetPaths) {
      const fileName = path.split('/').pop() || 'document';
      await client.models.CourseAsset.create({
        courseId,
        name: fileName,
        url: path,
        createdAt: now,
        updatedAt: now,
      } as any);
    }
  }

  // 9. Link AgenticSession to Course
  if (sessionId) {
    await client.models.AgenticSession.update({
      id: sessionId,
      courseId,
    } as any).catch((err: any) => console.warn('Failed to link session to course:', err));
  }

  return {
    courseId,
    compositeMapId: compositeMap.id,
    mapId,
  };
}
