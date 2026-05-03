import type { MapNode, MapEdge } from '../graph/state';

export interface Tier1Result {
  passed: boolean;
  failures: string[];
}

export function runTier1Checks(nodes: MapNode[], edges: MapEdge[], expectedRootLabel: string, isChildMap = false): Tier1Result {
  const failures: string[] = [];

  // 1.1 Node count (15-25)
  const minNodes = isChildMap ? 8 : 15;
  const maxNodes = isChildMap ? 15 : 25;
  if (nodes.length < minNodes || nodes.length > maxNodes) {
    failures.push(`Check 1.1: Node count is ${nodes.length}, expected ${minNodes}-${maxNodes}`);
  }

  // Build adjacency
  const childrenOf = new Map<number, number[]>();
  const parentOf = new Map<number, number[]>();
  for (const node of nodes) {
    childrenOf.set(node.id, []);
    parentOf.set(node.id, []);
  }
  const nodeIds = new Set(nodes.map((n) => n.id));

  for (const edge of edges) {
    // 1.7 Edge validity
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      failures.push(`Check 1.7: Edge ${edge.from}→${edge.to} references non-existent node`);
      continue;
    }
    childrenOf.get(edge.from)!.push(edge.to);
    parentOf.get(edge.to)!.push(edge.from);
  }

  // 1.5 Root integrity
  const roots = nodes.filter((n) => parentOf.get(n.id)!.length === 0);
  if (roots.length !== 1) {
    failures.push(`Check 1.5: Found ${roots.length} root nodes, expected exactly 1`);
    return { passed: false, failures };
  }
  const root = roots[0];

  // 1.6 Root label match
  if (root.label.toLowerCase() !== expectedRootLabel.toLowerCase()) {
    failures.push(`Check 1.6: Root label "${root.label}" does not match expected "${expectedRootLabel}"`);
  }

  // 1.4 Single parent
  for (const node of nodes) {
    if (node.id === root.id) continue;
    const parents = parentOf.get(node.id)!;
    if (parents.length !== 1) {
      failures.push(`Check 1.4: Node "${node.label}" has ${parents.length} parents, expected 1`);
    }
  }

  // 1.3 Acyclicity
  const visited = new Set<number>();
  const queue = [root.id];
  let hasCycle = false;
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) {
      hasCycle = true;
      break;
    }
    visited.add(current);
    for (const child of childrenOf.get(current) || []) {
      queue.push(child);
    }
  }
  if (hasCycle) {
    failures.push('Check 1.3: Cycle detected in the graph');
    // Skip depth check — recursing through a cycle would blow the stack.
    return { passed: false, failures };
  }

  // 1.2 Hierarchy depth — iterative BFS, cycle-safe even though we already returned on cycles.
  const depthVisited = new Set<number>();
  let frontier = [root.id];
  let depth = 0;
  while (frontier.length > 0) {
    depth++;
    const next: number[] = [];
    for (const nodeId of frontier) {
      if (depthVisited.has(nodeId)) continue;
      depthVisited.add(nodeId);
      for (const c of childrenOf.get(nodeId) || []) {
        if (!depthVisited.has(c)) next.push(c);
      }
    }
    frontier = next;
  }
  const minDepth = isChildMap ? 2 : 3;
  const maxAllowedDepth = 3;
  if (depth < minDepth || depth > maxAllowedDepth) {
    failures.push(`Check 1.2: Max hierarchy depth is ${depth}, expected ${minDepth}-${maxAllowedDepth}`);
  }

  // 1.8 Label uniqueness
  const labels = nodes.map((n) => n.label.toLowerCase());
  const uniqueLabels = new Set(labels);
  if (uniqueLabels.size !== labels.length) {
    const duplicates = labels.filter((l, i) => labels.indexOf(l) !== i);
    failures.push(`Check 1.8: Duplicate labels found: ${[...new Set(duplicates)].join(', ')}`);
  }

  // 1.9 Root branching (4-6)
  const rootChildren = childrenOf.get(root.id) || [];
  const minRootChildren = isChildMap ? 3 : 4;
  const maxRootChildren = isChildMap ? 5 : 6;
  if (rootChildren.length < minRootChildren || rootChildren.length > maxRootChildren) {
    failures.push(`Check 1.9: Root has ${rootChildren.length} children, expected ${minRootChildren}-${maxRootChildren}`);
  }

  // 1.10 Child branching (2-4 each)
  for (const childId of rootChildren) {
    const grandchildren = childrenOf.get(childId) || [];
    const childNode = nodes.find((n) => n.id === childId);
    const minGC = isChildMap ? 1 : 2;
    const maxGC = isChildMap ? 3 : 4;
    if (grandchildren.length < minGC || grandchildren.length > maxGC) {
      failures.push(`Check 1.10: "${childNode?.label}" has ${grandchildren.length} children, expected ${minGC}-${maxGC}`);
    }
  }

  // 1.11 Branch balance
  if (rootChildren.length > 1) {
    const childCounts = rootChildren.map((id) => (childrenOf.get(id) || []).length);
    const minCount = Math.min(...childCounts);
    const maxCount = Math.max(...childCounts);
    if (minCount > 0 && maxCount > 2 * minCount) {
      failures.push(`Check 1.11: Branch imbalance — child counts range from ${minCount} to ${maxCount} (max is >2x min)`);
    }
  }

  return { passed: failures.length === 0, failures };
}
