import { useMemo, useCallback, useEffect, useRef } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
} from 'd3-force';
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';
import MapFlowNode, { type MapFlowNodeData } from './MapFlowNode';

interface MapNode {
  id: number;
  label: string;
  description: string;
}

interface MapEdge {
  from: number;
  to: number;
  label: string;
}

interface MapFlowRendererProps {
  nodes: MapNode[];
  edges: MapEdge[];
  onNodeClick?: (node: MapNode) => void;
  nodeStatuses?: Record<string, { articleStatus?: string; childMapStatus?: string }>;
}

const nodeTypes = { mapNode: MapFlowNode };

const NODE_WIDTH = 200;
const NODE_HEIGHT = 60;

/** Find the root node — the one with no incoming edges */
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

interface SimNode extends SimulationNodeDatum {
  id: string;
  originalId: number;
}

/**
 * Use d3-force to compute stable positions:
 * - forceLink pulls connected nodes together
 * - forceManyBody pushes all nodes apart (repulsion)
 * - forceCenter keeps the graph centered
 * - forceCollide prevents node overlap based on node size
 *
 * Simulation runs synchronously for 300 ticks then freezes.
 */
function computeLayout(
  nodes: MapNode[],
  edges: MapEdge[],
  nodeStatuses?: Record<string, { articleStatus?: string; childMapStatus?: string }>,
): { nodes: Node[]; edges: Edge[] } {
  const idToKey = new Map(nodes.map((n) => [n.id, nodeLabelToConceptKey(n.label)]));

  // Build parent→children adjacency for seeding initial positions
  const childrenOf = new Map<number, number[]>();
  for (const e of edges) {
    const list = childrenOf.get(e.from) || [];
    list.push(e.to);
    childrenOf.set(e.from, list);
  }

  // Detect root: the node with no incoming edges
  const rootId = findRootId(nodes, edges);

  // Seed initial positions: root at center, level-1 evenly around a circle,
  // level-2 around their parent. This gives d3-force a structured starting
  // point so the simulation converges to a clean, untangled layout.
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
    .force('link', forceLink<SimNode, SimulationLinkDatum<SimNode>>(simLinks)
      .id((d) => d.id)
      .distance(220)
      .strength(0.5),
    )
    .force('charge', forceManyBody().strength(-2000))
    .force('center', forceCenter(0, 0).strength(0.05))
    .force('collide', forceCollide<SimNode>().radius(NODE_WIDTH).strength(1))
    .stop();

  // Pin root node at center
  const rootSim = simNodes.find((n) => n.originalId === rootId);
  if (rootSim) {
    rootSim.fx = 0;
    rootSim.fy = 0;
  }

  // Run simulation synchronously — enough ticks for full convergence
  for (let i = 0; i < 500; i++) {
    simulation.tick();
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

  // Build position lookup for handle selection
  const posMap = new Map(simNodes.map((sn) => [sn.originalId, { x: sn.x || 0, y: sn.y || 0 }]));

  /** Pick the best handle side based on relative position */
  function bestSide(dx: number, dy: number): 'right' | 'left' | 'top' | 'bottom' {
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'bottom' : 'top';
  }

  const opposite: Record<string, string> = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' };

  // Rank sides by preference for a given dx/dy (best first)
  function rankedSides(dx: number, dy: number): string[] {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const h: [string, string] = dx > 0 ? ['right', 'left'] : ['left', 'right'];
    const v: [string, string] = dy > 0 ? ['bottom', 'top'] : ['top', 'bottom'];
    return absX > absY ? [h[0], v[0], v[1], h[1]] : [v[0], h[0], h[1], v[1]];
  }

  // Pass 1: compute which side each level-1 node uses for its parent (root) edge
  // so level-2 edges can avoid that side on the level-1 node.
  const parentSideOnNode = new Map<number, string>(); // nodeId → side used for parent connection
  for (const edge of edges) {
    if (edge.from !== rootId) continue;
    const srcPos = posMap.get(edge.from) || { x: 0, y: 0 };
    const tgtPos = posMap.get(edge.to) || { x: 0, y: 0 };
    const side = bestSide(tgtPos.x - srcPos.x, tgtPos.y - srcPos.y);
    // The target (level-1 node) receives the edge on the opposite side
    parentSideOnNode.set(edge.to, opposite[side]);
  }

  // Pass 2: build edges with handle selection
  const flowEdges: Edge[] = edges.map((edge, i) => {
    const srcPos = posMap.get(edge.from) || { x: 0, y: 0 };
    const tgtPos = posMap.get(edge.to) || { x: 0, y: 0 };
    const dx = tgtPos.x - srcPos.x;
    const dy = tgtPos.y - srcPos.y;

    let sourceHandle = bestSide(dx, dy);
    let targetHandle = opposite[sourceHandle] as 'right' | 'left' | 'top' | 'bottom';

    // If source is a level-1 node, avoid using the side occupied by its parent edge
    const reservedSide = parentSideOnNode.get(edge.from);
    if (reservedSide && sourceHandle === reservedSide) {
      // Pick the next best side that isn't the reserved one
      const ranked = rankedSides(dx, dy);
      const alt = ranked.find((s) => s !== reservedSide);
      if (alt) {
        sourceHandle = alt as typeof sourceHandle;
        targetHandle = opposite[sourceHandle] as typeof targetHandle;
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
      style: { stroke: getEdgeColor(edge.from, rootId), strokeWidth: 1 },
      labelStyle: { fill: '#555', fontSize: 14, fontWeight: 500, opacity: 0 },
      labelBgStyle: { fill: '#f5f3ef', fillOpacity: 0 },
      animated: false,
    };
  });

  return { nodes: flowNodes, edges: flowEdges };
}

const edgeHoverStyles = `
  .react-flow__edge:hover .react-flow__edge-textbg { fill-opacity: 0.8 !important; }
  .react-flow__edge:hover .react-flow__edge-text { opacity: 1 !important; }
`;

const MapFlowRenderer = ({ nodes, edges, onNodeClick, nodeStatuses }: MapFlowRendererProps) => {
  const { nodes: layoutNodes, edges: layoutEdges } = useMemo(
    () => computeLayout(nodes, edges, nodeStatuses),
    [nodes, edges, nodeStatuses],
  );

  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState(layoutNodes);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState(layoutEdges);

  // Sync when layout recomputes (e.g. nodeStatuses change)
  const prevLayoutRef = useRef(layoutNodes);
  useEffect(() => {
    if (prevLayoutRef.current !== layoutNodes) {
      prevLayoutRef.current = layoutNodes;
      setFlowNodes(layoutNodes);
      setFlowEdges(layoutEdges);
    }
  }, [layoutNodes, layoutEdges, setFlowNodes, setFlowEdges]);

  const handleNodeClick: NodeMouseHandler = useCallback(
    (_, node) => {
      if (!onNodeClick) return;
      const originalNode = nodes.find((n) => String(n.id) === node.id);
      if (originalNode) onNodeClick(originalNode);
    },
    [nodes, onNodeClick],
  );

  return (
    <div className="w-full h-full">
      <style>{edgeHoverStyles}</style>
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.3}
        maxZoom={2}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} color="#c8c3b8" gap={24} size={1.5} style={{ backgroundColor: '#f5f3ef' }} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
};

export default MapFlowRenderer;
