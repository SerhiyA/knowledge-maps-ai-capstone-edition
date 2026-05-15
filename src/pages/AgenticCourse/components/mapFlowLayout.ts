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

/** Edge color follows the source node's depth: root → red, L1 → blue, L2+ → gray. */
function getEdgeColor(fromId: number, rootId: number, edges: MapEdge[]): string {
  const level = getNodeLevel(fromId, rootId, edges);
  if (level === 0) return '#D01722';
  if (level === 1) return '#3B82F6';
  return '#9CA3AF';
}

// Rough on-screen node dimensions, estimated from the label length and the
// per-level styling in MapFlowNode.tsx (font size + horizontal/vertical
// padding). computeLayout runs before render so real measurements aren't
// available; these estimates let the radial layout space nodes so edges stay
// visible regardless of label width. Levels deeper than 2 reuse level-2 sizing.
const NODE_FONT_PX: Record<0 | 1 | 2, number> = { 0: 48, 1: 40, 2: 36 };
const NODE_PAD_X_PX: Record<0 | 1 | 2, number> = { 0: 64, 1: 48, 2: 40 };
const NODE_PAD_Y_PX: Record<0 | 1 | 2, number> = { 0: 20, 1: 16, 2: 12 };
const CHAR_WIDTH_RATIO = 0.62; // avg glyph width as a fraction of font size

// Radial-layout tuning. MIN_EDGE_LENGTH is the guaranteed clear gap between a
// parent's and child's box borders; FAN_NODE_WIDTH is the per-child arc
// allowance used when fanning siblings around a parent. The root → level-1
// ring uses a tighter gap since a single wide node would otherwise push the
// whole ring far from the root.
const MIN_EDGE_LENGTH = 140;
const ROOT_RING_MIN_EDGE = 48;
const FAN_NODE_WIDTH = 384;

function estimateNodeSize(label: string, level: 0 | 1 | 2): { width: number; height: number } {
  const font = NODE_FONT_PX[level];
  const width = label.length * font * CHAR_WIDTH_RATIO + 2 * NODE_PAD_X_PX[level];
  // Non-root nodes carry a status bar beneath the label — add a rough allowance.
  const statusBar = level === 0 ? 0 : 32;
  const height = font * 1.3 + 2 * NODE_PAD_Y_PX[level] + statusBar;
  return { width, height };
}

/** Half-extent of a node box projected onto a direction — how far the box
 *  reaches from its center along the radial line at `dirAngle`. */
function radialHalfExtent(size: { width: number; height: number }, dirAngle: number): number {
  return Math.abs((size.width / 2) * Math.cos(dirAngle)) + Math.abs((size.height / 2) * Math.sin(dirAngle));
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
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const childrenOf = new Map<number, number[]>();
  for (const e of edges) {
    const list = childrenOf.get(e.from) || [];
    list.push(e.to);
    childrenOf.set(e.from, list);
  }

  const rootId = findRootId(nodes, edges);
  const level1 = childrenOf.get(rootId) || [];

  // Size the root → level-1 ring the same way as the deeper rings: it must
  // clear the root's radial half-extent + the widest level-1 node's, plus
  // ROOT_RING_MIN_EDGE of visible edge. `level1.length * 100` keeps arc room so
  // the level-1 nodes don't crowd around the ring.
  const rootSize = estimateNodeSize(nodeById.get(rootId)?.label ?? '', 0);
  let sizeR1 = 0;
  level1.forEach((childId, i) => {
    const angle = (-Math.PI / 2) + (2 * Math.PI * i) / level1.length;
    const childSize = estimateNodeSize(nodeById.get(childId)?.label ?? '', 1);
    const gap = radialHalfExtent(rootSize, angle) + radialHalfExtent(childSize, angle) + ROOT_RING_MIN_EDGE;
    sizeR1 = Math.max(sizeR1, gap);
  });
  const r1 = Math.max(460, level1.length * 100, sizeR1);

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

  // Enforce the flower/star topology at every depth: each node's children are
  // snapped onto a ring strictly outside the parent and fanned around the
  // parent's outward angle. Applied recursively so level-3+ chains also radiate
  // from the center like petals instead of drifting inward via the simulation.
  const placeSubtree = (
    parentId: number,
    parentAngle: number,
    parentRadius: number,
    availableWedge: number,
    visited: Set<number>,
  ): void => {
    if (visited.has(parentId)) return;
    visited.add(parentId);

    const kids = childrenOf.get(parentId) || [];
    if (kids.length === 0) return;

    // Size the parent→child ring gap from the actual (estimated) node
    // dimensions. childRadius is a center-to-center distance, so it must clear
    // the parent's radial half-extent + the widest child's radial half-extent
    // and still leave MIN_EDGE_LENGTH of visible edge between the two boxes.
    const parentLevel = getNodeLevel(parentId, rootId, edges);
    const parentSize = estimateNodeSize(nodeById.get(parentId)?.label ?? '', parentLevel);
    const parentHalf = radialHalfExtent(parentSize, parentAngle);

    let maxChildHalf = 0;
    for (const kidId of kids) {
      const kidSize = estimateNodeSize(
        nodeById.get(kidId)?.label ?? '',
        getNodeLevel(kidId, rootId, edges),
      );
      maxChildHalf = Math.max(maxChildHalf, radialHalfExtent(kidSize, parentAngle));
    }

    // Also keep the existing per-child arc allowance so wide fans don't crowd.
    const sizeGap = parentHalf + maxChildHalf + MIN_EDGE_LENGTH;
    const childRadius = parentRadius + Math.max(sizeGap, kids.length * 148);
    const angularNeeded = ((kids.length - 1) * FAN_NODE_WIDTH) / childRadius;
    const fanWidth = Math.min(angularNeeded, availableWedge * 0.85);

    kids.forEach((kidId, j) => {
      const kidSim = simNodes.find((s) => s.originalId === kidId);
      if (!kidSim) return;
      const t = kids.length === 1 ? 0 : j / (kids.length - 1) - 0.5;
      const kidAngle = parentAngle + t * fanWidth;
      kidSim.x = Math.cos(kidAngle) * childRadius;
      kidSim.y = Math.sin(kidAngle) * childRadius;

      // A lone child keeps the parent's full wedge; siblings split the fan.
      const subWedge = kids.length === 1 ? availableWedge : fanWidth / kids.length;
      placeSubtree(kidId, kidAngle, childRadius, subWedge, visited);
    });
  };

  const wedge = level1.length > 0 ? (2 * Math.PI) / level1.length : 2 * Math.PI;
  const placedSubtrees = new Set<number>([rootId]);
  for (const l1Id of level1) {
    const parentSim = simNodes.find((s) => s.originalId === l1Id);
    if (!parentSim) continue;
    const px = parentSim.x ?? 0;
    const py = parentSim.y ?? 0;
    placeSubtree(l1Id, Math.atan2(py, px), Math.hypot(px, py), wedge, placedSubtrees);
  }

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

  // Pass 1: for every node, record the side where its incoming (parent) edge
  // connects, so that node's outgoing edges to children can avoid that side.
  // The map is keyed by the node id (edge.to) — each node has one parent edge.
  const parentSideOnNode = new Map<number, string>();
  for (const edge of edges) {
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
      type: 'default', // step, smoothstep, straight, default
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 32,
        height: 32,
        color: getEdgeColor(edge.from, rootId, edges),
      },
      style: { stroke: getEdgeColor(edge.from, rootId, edges), strokeWidth: 3 },
      labelStyle: { fill: '#555', fontSize: 14, fontWeight: 500, opacity: 0 },
      labelBgStyle: { fill: '#f5f3ef', fillOpacity: 0 },
      animated: false,
    };
  });

  return { nodes: flowNodes, edges: flowEdges };
}
