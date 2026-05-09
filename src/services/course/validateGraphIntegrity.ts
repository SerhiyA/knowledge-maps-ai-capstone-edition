import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';

export interface IntegrityResult {
  valid: boolean;
  reasons: string[];
}

interface NodeShape { id: number; label: string }
interface EdgeShape { from: number; to: number }

export function validateGraphIntegrity(nodes: NodeShape[], edges: EdgeShape[]): IntegrityResult {
  // An empty graph is trivially valid — nothing to validate.
  if (nodes.length === 0) return { valid: true, reasons: [] };

  const reasons: string[] = [];
  const ids = new Set(nodes.map((n) => n.id));

  // 1. Edge endpoints exist.
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) {
      reasons.push(`Edge ${e.from} → ${e.to} references a node that does not exist`);
    }
  }

  // 2. Unique concept keys.
  const keyToCount = new Map<string, number>();
  for (const n of nodes) {
    const k = nodeLabelToConceptKey(n.label);
    keyToCount.set(k, (keyToCount.get(k) ?? 0) + 1);
  }
  for (const [k, count] of keyToCount) {
    if (count > 1) {
      reasons.push(`Duplicate concept key "${k}" — ${count} nodes have labels that normalise to the same key`);
    }
  }

  // Build adjacency (skip edges with bad endpoints — already reported above).
  const childrenOf = new Map<number, number[]>();
  const parentsOf = new Map<number, number[]>();
  for (const n of nodes) { childrenOf.set(n.id, []); parentsOf.set(n.id, []); }
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    childrenOf.get(e.from)!.push(e.to);
    parentsOf.get(e.to)!.push(e.from);
  }

  // 3. Acyclic (iterative DFS — colour-marking, not the BFS visited approach which
  // can't distinguish a back-edge from re-visiting a tree node).
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const colour = new Map<number, number>();
  for (const n of nodes) colour.set(n.id, WHITE);
  let cycleDetected = false;

  function dfs(start: number): void {
    const stack: Array<{ node: number; iter: Iterator<number> }> = [
      { node: start, iter: (childrenOf.get(start) ?? [])[Symbol.iterator]() },
    ];
    colour.set(start, GRAY);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = top.iter.next();
      if (next.done) {
        colour.set(top.node, BLACK);
        stack.pop();
        continue;
      }
      const child = next.value;
      const c = colour.get(child) ?? WHITE;
      if (c === GRAY) { cycleDetected = true; return; }
      if (c === BLACK) continue;
      colour.set(child, GRAY);
      stack.push({ node: child, iter: (childrenOf.get(child) ?? [])[Symbol.iterator]() });
    }
  }
  for (const n of nodes) {
    if (cycleDetected) break;
    if ((colour.get(n.id) ?? WHITE) === WHITE) dfs(n.id);
  }
  if (cycleDetected) reasons.push('Cycle detected in the graph');

  // 4. Connected: find the root (no parents) and BFS from it.
  if (!cycleDetected) {
    const roots = nodes.filter((n) => (parentsOf.get(n.id) ?? []).length === 0);
    if (roots.length === 0) {
      reasons.push('No root node — every node has at least one parent');
    } else if (roots.length > 1) {
      reasons.push(`Multiple root nodes (${roots.length}); the graph is disconnected`);
    } else {
      const reachable = new Set<number>();
      const queue = [roots[0].id];
      while (queue.length) {
        const cur = queue.shift()!;
        if (reachable.has(cur)) continue;
        reachable.add(cur);
        for (const c of childrenOf.get(cur) ?? []) queue.push(c);
      }
      const unreachable = nodes.filter((n) => !reachable.has(n.id)).map((n) => n.label);
      if (unreachable.length > 0) {
        reasons.push(`Unreachable nodes from root: ${unreachable.join(', ')}`);
      }
    }
  }

  return { valid: reasons.length === 0, reasons };
}
