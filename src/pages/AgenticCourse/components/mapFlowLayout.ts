import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from 'd3-force';
import { MarkerType, type Node, type Edge } from '@xyflow/react';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';
import type { MapFlowNodeData } from './MapFlowNode';

export interface MapNode {
  id: number;
  label: string;
  description: string;
}

export interface MapEdge {
  from: number;
  to: number;
  label: string;
}

export interface MapData {
  nodes: MapNode[];
  edges: MapEdge[];
}

export type NodeStatuses = Record<string, { articleStatus?: string; childMapStatus?: string }>;

/** Parse the JSON map string the agentic pipeline streams from the LLM. */
export function parsePipelineMap(json: string | null): MapData | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) return null;
    return parsed as MapData;
  } catch {
    return null;
  }
}

/** Find the root node id (no incoming edges) for a parsed map. */
export function findRootNodeId(map: MapData): number | null {
  if (!map.nodes.length) return null;
  const hasIncoming = new Set(map.edges.map((e) => e.to));
  const root = map.nodes.find((n) => !hasIncoming.has(n.id));
  return root?.id ?? map.nodes[0].id;
}

const NODE_WIDTH = 200;
const NODE_HEIGHT = 60;
const SIMULATION_TICKS = 500;

interface SimNode extends SimulationNodeDatum {
  id: string;
  originalId: number;
}

/** Find the root node — the one with no incoming edges. */
function findRootId(nodes: MapNode[], edges: MapEdge[]): number {
  const hasIncoming = new Set(edges.map((e) => e.to));
  const root = nodes.find((n) => !hasIncoming.has(n.id));
  return root ? root.id : nodes[0]?.id ?? 1;
}

function getNodeLevel(nodeId: number, rootId: number, edges: MapEdge[]): 0 | 1 | 2 {
  if (nodeId === rootId) return 0;
  const parentEdge = edges.find((e) => e.to === nodeId);
  if (parentEdge && parentEdge.from === rootId) return 1;
  return 2;
}

function getEdgeColor(fromId: number, rootId: number): string {
  if (fromId === rootId) return '#D01722';
  return '#3B82F6';
}

/** Pick the best handle side based on relative position. */
function bestSide(dx: number, dy: number): 'right' | 'left' | 'top' | 'bottom' {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'bottom' : 'top';
}

const oppositeSide: Record<string, string> = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' };

/** Rank handle sides by preference for a given dx/dy (best first). */
function rankedSides(dx: number, dy: number): string[] {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const horizontal: [string, string] = dx > 0 ? ['right', 'left'] : ['left', 'right'];
  const vertical: [string, string] = dy > 0 ? ['bottom', 'top'] : ['top', 'bottom'];
  return absX > absY ? [horizontal[0], vertical[0], vertical[1], horizontal[1]] : [vertical[0], horizontal[0], horizontal[1], vertical[1]];
}

/**
 * Use d3-force to compute stable positions:
 * - forceLink pulls connected nodes together
 * - forceManyBody pushes all nodes apart (repulsion)
 * - forceCenter keeps the graph centered
 * - forceCollide prevents node overlap based on node size
 *
 * Simulation runs synchronously until convergence, then handle sides are picked
 * to avoid the level-1 → root edge colliding with level-1 → level-2 edges.
 */
export function computeLayout(
  nodes: MapNode[],
  edges: MapEdge[],
  nodeStatuses?: NodeStatuses,
): { nodes: Node[]; edges: Edge[] } {
  const idToKey = new Map(nodes.map((n) => [n.id, nodeLabelToConceptKey(n.label)]));

  const childrenOf = new Map<number, number[]>();
  for (const e of edges) {
    const list = childrenOf.get(e.from) || [];
    list.push(e.to);
    childrenOf.set(e.from, list);
  }

  const rootId = findRootId(nodes, edges);
  const level1 = childrenOf.get(rootId) || [];
  const r1 = Math.max(350, level1.length * 80);
  const initialPos = new Map<number, { x: number; y: number }>();
  initialPos.set(rootId, { x: 0, y: 0 });

  level1.forEach((childId, i) => {
    const angle = (-Math.PI / 2) + (2 * Math.PI * i) / level1.length;
    const cx = Math.cos(angle) * r1;
    const cy = Math.sin(angle) * r1;
    initialPos.set(childId, { x: cx, y: cy });

    const grandchildren = childrenOf.get(childId) || [];
    const r2 = r1 * 0.5;
    grandchildren.forEach((gcId, j) => {
      const gcAngle = angle - 0.3 + (0.6 * j) / Math.max(grandchildren.length - 1, 1);
      initialPos.set(gcId, {
        x: cx + Math.cos(gcAngle) * r2,
        y: cy + Math.sin(gcAngle) * r2,
      });
    });
  });

  const simNodes: SimNode[] = nodes.map((n) => {
    const pos = initialPos.get(n.id) || { x: (Math.random() - 0.5) * 600, y: (Math.random() - 0.5) * 600 };
    return { id: String(n.id), originalId: n.id, x: pos.x, y: pos.y };
  });

  const simLinks: SimulationLinkDatum<SimNode>[] = edges.map((e) => ({
    source: String(e.from),
    target: String(e.to),
  }));

  const simulation = forceSimulation(simNodes)
    .force('link', forceLink<SimNode, SimulationLinkDatum<SimNode>>(simLinks).id((d) => d.id).distance(140).strength(1))
    .force('charge', forceManyBody().strength(-600))
    .force('center', forceCenter(0, 0).strength(0.05))
    .force('collide', forceCollide<SimNode>().radius(NODE_WIDTH).strength(1))
    .stop();

  // Pin root AND L1 to their seeded ring positions. L1 stays rigid so L2 nodes
  // can only fan out from a fixed parent — that's what produces the petal/star
  // topology instead of L1s drifting and L2s scattering.
  const level1Set = new Set(level1);
  for (const sim of simNodes) {
    if (sim.originalId === rootId || level1Set.has(sim.originalId)) {
      const pos = initialPos.get(sim.originalId);
      if (pos) {
        sim.fx = pos.x;
        sim.fy = pos.y;
      }
    }
  }

  for (let i = 0; i < SIMULATION_TICKS; i++) simulation.tick();

  const flowNodes: Node[] = nodes.map((node) => {
    const simNode = simNodes.find((sn) => sn.originalId === node.id)!;
    const level = getNodeLevel(node.id, rootId, edges);
    const conceptKey = idToKey.get(node.id) || '';
    const status = nodeStatuses?.[conceptKey];

    return {
      id: String(node.id),
      type: 'mapNode',
      position: { x: (simNode.x || 0) - NODE_WIDTH / 2, y: (simNode.y || 0) - NODE_HEIGHT / 2 },
      data: {
        label: node.label,
        description: node.description,
        level,
        articleStatus: status?.articleStatus,
        childMapStatus: status?.childMapStatus,
        isRoot: node.id === rootId,
      } satisfies MapFlowNodeData,
    };
  });

  const posMap = new Map(simNodes.map((sn) => [sn.originalId, { x: sn.x || 0, y: sn.y || 0 }]));

  // Pass 1: compute which side each level-1 node uses for its parent (root) edge,
  // so level-2 edges can avoid that side on the level-1 node.
  const parentSideOnNode = new Map<number, string>();
  for (const edge of edges) {
    if (edge.from !== rootId) continue;
    const srcPos = posMap.get(edge.from) || { x: 0, y: 0 };
    const tgtPos = posMap.get(edge.to) || { x: 0, y: 0 };
    const side = bestSide(tgtPos.x - srcPos.x, tgtPos.y - srcPos.y);
    parentSideOnNode.set(edge.to, oppositeSide[side]);
  }

  // Pass 2: build edges with handle selection.
  const flowEdges: Edge[] = edges.map((edge, i) => {
    const srcPos = posMap.get(edge.from) || { x: 0, y: 0 };
    const tgtPos = posMap.get(edge.to) || { x: 0, y: 0 };
    const dx = tgtPos.x - srcPos.x;
    const dy = tgtPos.y - srcPos.y;

    let sourceHandle = bestSide(dx, dy);
    let targetHandle = oppositeSide[sourceHandle] as 'right' | 'left' | 'top' | 'bottom';

    const reservedSide = parentSideOnNode.get(edge.from);
    if (reservedSide && sourceHandle === reservedSide) {
      const ranked = rankedSides(dx, dy);
      const alt = ranked.find((s) => s !== reservedSide);
      if (alt) {
        sourceHandle = alt as typeof sourceHandle;
        targetHandle = oppositeSide[sourceHandle] as typeof targetHandle;
      }
    }

    return {
      id: `e${i}`,
      source: String(edge.from),
      target: String(edge.to),
      sourceHandle,
      targetHandle,
      label: edge.label,
      type: 'default',
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 32,
        height: 32,
        color: getEdgeColor(edge.from, rootId),
      },
      style: { stroke: getEdgeColor(edge.from, rootId), strokeWidth: 1 },
      labelStyle: { fill: '#555', fontSize: 14, fontWeight: 500, opacity: 0 },
      labelBgStyle: { fill: '#f5f3ef', fillOpacity: 0 },
      animated: false,
    };
  });

  return { nodes: flowNodes, edges: flowEdges };
}
