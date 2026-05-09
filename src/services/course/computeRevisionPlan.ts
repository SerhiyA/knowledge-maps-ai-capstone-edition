import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';

// ─── Pure planning types & function ────────────────────────────────────────

export interface RevisionPlan {
  removedNodeKeys: string[];
  addedNodeKeys: string[];
  removedEdgeDbIds: string[];
  addedEdges: Array<{ fromKey: string; toKey: string; label: string }>;
  removedNodeDbIdByKey: Map<string, string>;
  addedNodeByKey: Map<string, { label: string; description: string }>;
}

export function computeRevisionPlan(
  oldNodes: Array<{ id: string; conceptKey: string }>,
  oldEdges: Array<{ id: string; from: string; to: string }>,
  newNodes: Array<{ id: number; label: string; description: string }>,
  newEdges: Array<{ from: number; to: number; label: string }>,
): RevisionPlan {
  const oldKeyToDbId = new Map<string, string>();
  for (const n of oldNodes) oldKeyToDbId.set(n.conceptKey, n.id);

  const newKeyToNode = new Map<string, { label: string; description: string }>();
  const intIdToKey = new Map<number, string>();
  for (const n of newNodes) {
    const k = nodeLabelToConceptKey(n.label);
    newKeyToNode.set(k, { label: n.label, description: n.description });
    intIdToKey.set(n.id, k);
  }

  const oldKeys = new Set(oldKeyToDbId.keys());
  const newKeys = new Set(newKeyToNode.keys());

  const removedNodeKeys = [...oldKeys].filter((k) => !newKeys.has(k));
  const addedNodeKeys = [...newKeys].filter((k) => !oldKeys.has(k));

  const removedNodeDbIdByKey = new Map<string, string>();
  for (const k of removedNodeKeys) removedNodeDbIdByKey.set(k, oldKeyToDbId.get(k)!);

  const addedNodeByKey = new Map<string, { label: string; description: string }>();
  for (const k of addedNodeKeys) addedNodeByKey.set(k, newKeyToNode.get(k)!);

  // Edge tuples by (fromKey, toKey).
  const newEdgeTuples = new Set<string>();
  for (const e of newEdges) {
    const fromKey = intIdToKey.get(e.from);
    const toKey = intIdToKey.get(e.to);
    if (!fromKey || !toKey) continue;
    newEdgeTuples.add(`${fromKey}::${toKey}`);
  }

  const oldTupleToDbId = new Map<string, string>();
  for (const e of oldEdges) {
    if (!e.from || !e.to) continue;
    oldTupleToDbId.set(`${e.from}::${e.to}`, e.id);
  }

  const removedEdgeDbIds: string[] = [];
  for (const [tuple, dbId] of oldTupleToDbId) {
    if (!newEdgeTuples.has(tuple)) removedEdgeDbIds.push(dbId);
  }

  const addedEdges: Array<{ fromKey: string; toKey: string; label: string }> = [];
  for (const e of newEdges) {
    const fromKey = intIdToKey.get(e.from);
    const toKey = intIdToKey.get(e.to);
    if (!fromKey || !toKey) continue;
    if (oldTupleToDbId.has(`${fromKey}::${toKey}`)) continue;
    addedEdges.push({ fromKey, toKey, label: e.label });
  }

  return {
    removedNodeKeys,
    addedNodeKeys,
    removedEdgeDbIds,
    addedEdges,
    removedNodeDbIdByKey,
    addedNodeByKey,
  };
}
