import { useMemo, useCallback, useEffect, useRef } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  useNodesState,
  useEdgesState,
  type NodeMouseHandler,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import MapFlowNode from './MapFlowNode';
import { computeLayout, type MapNode, type MapEdge, type NodeStatuses } from './mapFlowLayout';

interface MapFlowRendererProps {
  nodes: MapNode[];
  edges: MapEdge[];
  onNodeClick?: (node: MapNode) => void;
  nodeStatuses?: NodeStatuses;
}

const nodeTypes = { mapNode: MapFlowNode };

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

  // Sync when layout recomputes (e.g. nodeStatuses change).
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
