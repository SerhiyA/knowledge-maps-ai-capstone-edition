import { useCallback, useState } from 'react';

export interface SelectedNode {
  id: number;
  label: string;
  description: string;
}

export function useNodeSidebarSelection() {
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleNodeClick = useCallback((node: SelectedNode) => {
    setSelectedNode(node);
    setSidebarOpen(true);
  }, []);

  return { selectedNode, sidebarOpen, setSidebarOpen, handleNodeClick };
}
