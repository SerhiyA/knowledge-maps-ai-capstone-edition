import { useCallback, useState } from 'react';
import type { SelectedNode } from '../types';

export function useNodeSidebarSelection() {
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleNodeClick = useCallback((node: SelectedNode) => {
    setSelectedNode(node);
    setSidebarOpen(true);
  }, []);

  return { selectedNode, sidebarOpen, setSidebarOpen, handleNodeClick };
}
