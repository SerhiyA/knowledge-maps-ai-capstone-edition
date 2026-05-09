# Agentic Map Editing — Phase 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement task-by-task.

**Goal:** Production-hardening of the map-editing flow. Add the safety net that catches LLM-produced corruption at the persistence boundary, surface destructive consequences (article deletion) before the user confirms, cap runaway revisions, and clean up the workspace orchestrator that's grown unwieldy across two phases.

**Architecture:** No new vendor surfaces. Builds on the pure `computeRevisionPlan` extracted in Phase 2 — we add a `previewRevision` method that exposes the plan + an article-impact count without mutating, plus a pure `validateGraphIntegrity` function called inside `applyRevision` before any writes. Frontend gets a `ConfirmDialog` step on the Apply path, plus a small extracted hook to slim down `useAgenticWorkspace`.

**Tech Stack:** Same — TypeScript, Vitest, Amplify Gen 2, React 19.

**Source spec:** `AGENTIC_MAP_EDITING_SPEC.md` §6 Phase 3 (items #4, #5, #6) plus Phase 2 review minor #9.

**Critical rules from project memory:**
- Test-first.
- New code uses dependency injection where it interacts with services.
- DO NOT auto-commit between tasks.
- Tests live in `__tests__/` folders next to features.

---

## File Structure

| File | Action | Purpose |
|---|---|---|
| `src/services/course/Course.service.ts` | modify | Add `previewRevision` (loads + plans, no mutations) and `validateGraphIntegrity` import; call validator at the top of `executeRevisionPlan`. |
| `src/services/course/computeRevisionPlan.ts` | create | Promote the existing `computeRevisionPlan` from inside `Course.service.ts` to its own file (Phase 2 deferred this; Phase 3 has the second consumer — `previewRevision`). Move the `RevisionPlan` interface too. |
| `src/services/course/validateGraphIntegrity.ts` | create | Pure validator. Inputs: `nodes` and `edges` of the proposed map. Outputs `{ valid: true } \| { valid: false; reasons: string[] }`. Checks: acyclic (BFS), connected (all reachable from root), unique concept keys, all edge endpoints exist. |
| `src/services/course/__tests__/computeRevisionPlan.test.ts` | create | Move the existing 4 tests from `Course.service.test.ts` into a dedicated file (or leave them — see Task 1 note). |
| `src/services/course/__tests__/validateGraphIntegrity.test.ts` | create | Tests for each integrity rule. |
| `src/services/course/types.ts` | modify | Add `RevisionPreview` type. |
| `src/services/agenticPipeline/AgenticPipeline.service.ts` | modify | Add a small attempt-count check inside `reviseMap` (or rather, the backend handler) — see Task 3 for the persistence call. |
| `amplify/functions/agentic-pipeline/handler.ts` | modify | In `handleRevise`, count existing user-revision messages on the session. If ≥ 10, write a system message + reject without calling the graph. |
| `src/pages/AgenticCourse/hooks/useApplyRevision.ts` | modify | Two-stage flow: `preview()` returns counts; `apply()` executes. Caller decides whether to show a confirm dialog. |
| `src/pages/AgenticCourse/hooks/__tests__/useApplyRevision.test.ts` | modify | Add tests for `preview` path and the no-impact short-circuit. |
| `src/pages/AgenticCourse/hooks/useMapSaveProps.ts` | create | New hook extracting the 25-line `save` prop ternary from `useAgenticWorkspace`. |
| `src/pages/AgenticCourse/hooks/__tests__/useMapSaveProps.test.ts` | create | Unit tests for the prop selection logic. |
| `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts` | modify | Replace the ternary with a call to `useMapSaveProps`; wire the preview-first flow into the Apply button's `onSave`. |
| `src/pages/AgenticCourse/components/ApplyRevisionDialog.tsx` | create | Small component: wraps `ConfirmDialog` with the deletion-preview message. |

---

## Task 1: Promote `computeRevisionPlan` to its own file

**Why:** Phase 3 adds a second consumer (`previewRevision`). The Phase 2 review explicitly said "promote when a second consumer arrives." That trigger has now fired.

**Files:**
- Create: `src/services/course/computeRevisionPlan.ts`
- Modify: `src/services/course/Course.service.ts` (re-export or import from the new file)
- Move (or leave & re-route): the existing 4 `computeRevisionPlan` tests in `src/services/course/__tests__/Course.service.test.ts`

**Note on test placement:** The simplest move is to relocate just the `describe('computeRevisionPlan', ...)` block into a new `__tests__/computeRevisionPlan.test.ts` file, leaving the 5 `applyRevision` integration tests in place. Update the import to `from '../computeRevisionPlan'`.

- [ ] **Step 1:** Cut the `RevisionPlan` interface and the `computeRevisionPlan` function from `Course.service.ts`. Paste into a new `src/services/course/computeRevisionPlan.ts`. Export both.
- [ ] **Step 2:** In `Course.service.ts`, replace the moved code with `import { computeRevisionPlan, type RevisionPlan } from './computeRevisionPlan';`.
- [ ] **Step 3:** Move the existing `describe('computeRevisionPlan', ...)` block from `Course.service.test.ts` into a new file `src/services/course/__tests__/computeRevisionPlan.test.ts`. Update the import: `import { computeRevisionPlan } from '../computeRevisionPlan';`.
- [ ] **Step 4:** Run `yarn test --run` → expected 55/14 (no count change, just split across files now 55/15).
- [ ] **Step 5:** `yarn build`.

---

## Task 2: Build `validateGraphIntegrity` pure validator

**Why:** Spec §5.4 lists cycles, disconnected graphs, and duplicate concept keys as known sharp edges of the no-validator patch path. Spec §6 Phase 3 #6 calls for a "thin graph integrity pre-save check inside the apply step (acyclic, connected, unique concept keys) — only on apply, not in the patch path itself."

**Files:**
- Create: `src/services/course/validateGraphIntegrity.ts`
- Create: `src/services/course/__tests__/validateGraphIntegrity.test.ts`

**Behavior:**

```ts
export interface IntegrityResult {
  valid: boolean;
  reasons: string[];
}

export function validateGraphIntegrity(
  nodes: Array<{ id: number; label: string }>,
  edges: Array<{ from: number; to: number }>,
): IntegrityResult
```

Checks (in order):
1. **Edge endpoints exist** — every `from`/`to` references a node in `nodes`.
2. **Unique concept keys** — `nodeLabelToConceptKey(label)` produces a unique value per node. Two labels collapsing to the same key (e.g., "A_B" and "A B") would corrupt persistence; the apply step would silently overwrite.
3. **Acyclic** — BFS from each potential root finds no cycles. Reuse the existing approach from `amplify/functions/agentic-pipeline/evaluation/tier1.ts` (cycle detection lives there). Don't import the lambda code — replicate the small algorithm here. Frontend service can't depend on `amplify/`.
4. **Connected** — all nodes are reachable from the single root (the node with no incoming edges). If there's no single root or some nodes are unreachable, fail.

If any check fails, accumulate reasons. Return all violations in one pass so the user sees the full picture.

- [ ] **Step 1: Write failing tests** covering each rule (one test per check, plus a happy path):

```ts
import { describe, it, expect } from 'vitest';
import { validateGraphIntegrity } from '../validateGraphIntegrity';

describe('validateGraphIntegrity', () => {
  it('passes for a clean tree', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'Root' },
        { id: 2, label: 'Child A' },
        { id: 3, label: 'Child B' },
      ],
      [
        { from: 1, to: 2 },
        { from: 1, to: 3 },
      ],
    );
    expect(result.valid).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it('fails when an edge endpoint references a non-existent node', () => {
    const result = validateGraphIntegrity(
      [{ id: 1, label: 'Root' }],
      [{ from: 1, to: 99 }],
    );
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /99/.test(r))).toBe(true);
  });

  it('fails when two labels produce the same concept key', () => {
    // "Foo Bar" and "Foo_Bar" both → "foo-bar" (or whatever the canonicaliser yields).
    // Use a value pair you've verified collapses; the test asserts the failure exists.
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'Root' },
        { id: 2, label: 'Foo Bar' },
        { id: 3, label: 'Foo-Bar' },
      ],
      [
        { from: 1, to: 2 },
        { from: 1, to: 3 },
      ],
    );
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /duplicate.*concept.*key/i.test(r))).toBe(true);
  });

  it('fails on a cycle', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'A' },
        { id: 2, label: 'B' },
      ],
      [
        { from: 1, to: 2 },
        { from: 2, to: 1 },
      ],
    );
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /cycle/i.test(r))).toBe(true);
  });

  it('fails when nodes are disconnected from the root', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'Root' },
        { id: 2, label: 'Reachable' },
        { id: 3, label: 'Orphan' }, // no incoming edge to root component
      ],
      [{ from: 1, to: 2 }],
    );
    expect(result.valid).toBe(false);
    expect(result.reasons.some((r) => /unreachable|disconnect/i.test(r))).toBe(true);
  });

  it('accumulates multiple violations in one result', () => {
    const result = validateGraphIntegrity(
      [
        { id: 1, label: 'A' },
        { id: 2, label: 'A' }, // duplicate label → duplicate concept key
      ],
      [
        { from: 1, to: 2 },
        { from: 2, to: 99 }, // bad endpoint
      ],
    );
    expect(result.reasons.length).toBeGreaterThanOrEqual(2);
  });
});
```

- [ ] **Step 2: Run** → expected red.

- [ ] **Step 3: Implement** `src/services/course/validateGraphIntegrity.ts`:

```ts
import { nodeLabelToConceptKey } from '@/utils/nodeLabelToConceptKey';

export interface IntegrityResult {
  valid: boolean;
  reasons: string[];
}

interface NodeShape { id: number; label: string; }
interface EdgeShape { from: number; to: number; }

export function validateGraphIntegrity(nodes: NodeShape[], edges: EdgeShape[]): IntegrityResult {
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

  // Build adjacency (skip edges with bad endpoints).
  const childrenOf = new Map<number, number[]>();
  const parentsOf = new Map<number, number[]>();
  for (const n of nodes) { childrenOf.set(n.id, []); parentsOf.set(n.id, []); }
  for (const e of edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) continue;
    childrenOf.get(e.from)!.push(e.to);
    parentsOf.get(e.to)!.push(e.from);
  }

  // 3. Acyclic — BFS from every node with no parents (or any node if all have parents == cycle).
  const visited = new Set<number>();
  const seen = new Set<number>();
  let cycleDetected = false;
  function dfs(start: number): void {
    const stack: Array<{ node: number; iter: Iterator<number> }> = [
      { node: start, iter: (childrenOf.get(start) ?? [])[Symbol.iterator]() },
    ];
    seen.add(start);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = top.iter.next();
      if (next.done) {
        seen.delete(top.node);
        visited.add(top.node);
        stack.pop();
        continue;
      }
      const child = next.value;
      if (seen.has(child)) { cycleDetected = true; return; }
      if (visited.has(child)) continue;
      seen.add(child);
      stack.push({ node: child, iter: (childrenOf.get(child) ?? [])[Symbol.iterator]() });
    }
  }
  for (const n of nodes) {
    if (cycleDetected) break;
    if (visited.has(n.id)) continue;
    dfs(n.id);
  }
  if (cycleDetected) {
    reasons.push('Cycle detected in the graph');
  }

  // 4. Connected — find the unique root (no parents) and BFS from it; every node must be reached.
  const roots = nodes.filter((n) => (parentsOf.get(n.id) ?? []).length === 0);
  if (roots.length === 1 && !cycleDetected) {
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
  } else if (roots.length === 0 && !cycleDetected) {
    reasons.push('No root node — every node has at least one parent');
  } else if (roots.length > 1) {
    reasons.push(`Multiple root nodes (${roots.length}); the graph is disconnected`);
  }

  return { valid: reasons.length === 0, reasons };
}
```

- [ ] **Step 4: Run tests** → expected green (6 tests pass).

- [ ] **Step 5:** `yarn build`.

---

## Task 3: Wire integrity check + preview into `Course.service`

**Files:**
- Modify: `src/services/course/Course.service.ts`
- Modify: `src/services/course/types.ts`
- Modify: `src/services/course/__tests__/Course.service.test.ts`

### 3a. `previewRevision` method

Add to `CourseService`:

```ts
async previewRevision(input: ApplyRevisionInput): Promise<RevisionPreview> {
  const { mapId, compositeMapId, nodes: newNodes, edges: newEdges } = input;
  const { oldNodes, oldEdges } = await this.loadCurrentMapState(mapId);
  const plan = computeRevisionPlan(oldNodes, oldEdges, newNodes, newEdges);

  // Count articles that would be deleted.
  let articlesToDelete = 0;
  for (const k of plan.removedNodeKeys) {
    const { data: arts } = await this.client.models.Article.listArticleByCompositeMapIdAndConceptKey({
      compositeMapId,
      conceptKey: { eq: k },
    });
    articlesToDelete += (arts ?? []).length;
  }

  return {
    addedNodes: plan.addedNodeKeys.length,
    removedNodes: plan.removedNodeKeys.length,
    addedEdges: plan.addedEdges.length,
    removedEdges: plan.removedEdgeDbIds.length,
    articlesToDelete,
  };
}
```

In `types.ts`:

```ts
export interface RevisionPreview {
  addedNodes: number;
  removedNodes: number;
  addedEdges: number;
  removedEdges: number;
  articlesToDelete: number;
}
```

### 3b. Integrity check at top of `executeRevisionPlan`

Make `applyRevision` call `validateGraphIntegrity(input.nodes, input.edges)` BEFORE `loadCurrentMapState`. If invalid, throw a typed error so the UI can display all reasons:

```ts
async applyRevision(input: ApplyRevisionInput): Promise<{ deletedArticles: number; addedNodes: number; removedNodes: number }> {
  const integrity = validateGraphIntegrity(input.nodes, input.edges);
  if (!integrity.valid) {
    throw new Error(`Map integrity check failed: ${integrity.reasons.join('; ')}`);
  }
  // ... existing body unchanged
}
```

Add `import { validateGraphIntegrity } from './validateGraphIntegrity';` at the top.

### 3c. Tests

Add to `Course.service.test.ts`:

```ts
describe('CourseService.previewRevision', () => {
  it('returns counts without writing to the DB', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: '' },
      { id: 'n2', conceptKey: 'gone', label: 'Gone', description: '' },
    ];
    const existingArticles = [{ id: 'art1', conceptKey: 'gone', compositeMapId: 'cm1' }];
    const newNodes: MapNode[] = [{ id: 1, label: 'A', description: '' }];
    const { client, calls } = fakeClient({ existingNodes, existingArticles });
    const service = new CourseService(client);
    const preview = await service.previewRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: [] });
    expect(preview).toEqual({
      addedNodes: 0, removedNodes: 1, addedEdges: 0, removedEdges: 0, articlesToDelete: 1,
    });
    expect(calls.nodeDelete).toHaveLength(0);
    expect(calls.articleDelete).toHaveLength(0);
    expect(calls.nodeCreate).toHaveLength(0);
  });
});

describe('CourseService.applyRevision integrity check', () => {
  it('rejects an apply that would create a cycle, before any DB write', async () => {
    const { client, calls } = fakeClient();
    const service = new CourseService(client);
    await expect(
      service.applyRevision({
        mapId: 'm1',
        compositeMapId: 'cm1',
        nodes: [{ id: 1, label: 'A', description: '' }, { id: 2, label: 'B', description: '' }],
        edges: [{ from: 1, to: 2, label: 'has' }, { from: 2, to: 1, label: 'cycle' }],
      }),
    ).rejects.toThrow(/integrity.*cycle/i);
    expect(calls.nodeDelete).toHaveLength(0);
    expect(calls.nodeCreate).toHaveLength(0);
  });
});
```

- [ ] Steps: standard TDD — write failing tests, see red, implement, see green, build.

---

## Task 4: Cap revision attempts in the backend handler

**Why:** Spec #5. A planner that consistently fails to produce a satisfying revision (or a frontend bug) could fire revisions in a tight loop, burning tokens silently.

**Files:**
- Modify: `amplify/functions/agentic-pipeline/handler.ts`

**Behavior:** In `handleRevise`, before calling the graph, count `AgenticMessage` rows on the session with `role: 'user'`. If ≥ 10, write a system message ("Revision limit reached for this session — start a new conversation to continue.") and return early without invoking the graph.

The user can hit `Discard` or "New" to reset and start a fresh session.

```ts
const MAX_REVISIONS_PER_SESSION = 10;

async function handleRevise({ sessionId, ... }: ReviseArgs): Promise<string> {
  // ... existing session lookup, status update ...

  // Count user messages (each revision adds exactly one user message via the optimistic frontend path).
  const { data: msgs } = await client.models.AgenticMessage.listAgenticMessageBySessionIdAndCreatedAt({
    sessionId,
  });
  const userCount = (msgs ?? []).filter((m: any) => m.role === 'user').length;
  if (userCount >= MAX_REVISIONS_PER_SESSION) {
    await writeMessage(sessionId, 'system', `Revision limit reached (${MAX_REVISIONS_PER_SESSION}). Start a new conversation to continue editing.`);
    await updateSessionStatus(sessionId, 'COMPLETED');
    return JSON.stringify({ sessionId, status: 'COMPLETED', error: 'revision_limit' });
  }

  // ... rest of existing handleRevise unchanged ...
}
```

(Use whatever the actual GSI name is on `AgenticMessage` — check the schema. If there's no GSI by sessionId, fall back to a small list-with-filter; this is a one-shot count.)

- [ ] Test verification: backend tests still pass; type-check clean. No new unit test added — this is a server-side guardrail integration-tested via the smoke flow.

---

## Task 5: Two-stage `useApplyRevision` (preview → confirm → apply)

**Files:**
- Modify: `src/pages/AgenticCourse/hooks/useApplyRevision.ts`
- Modify: `src/pages/AgenticCourse/hooks/__tests__/useApplyRevision.test.ts`
- Create: `src/pages/AgenticCourse/components/ApplyRevisionDialog.tsx`

### 5a. Hook — split `apply` into `preview` + `confirm`

```ts
import { useCallback, useState } from 'react';
import { courseService } from '@/services/course';
import type { ApplyRevisionInput, RevisionPreview } from '@/services/course/types';

interface ApplyResult {
  deletedArticles: number;
  addedNodes: number;
  removedNodes: number;
}

interface UseApplyRevisionArgs {
  onApplied: (result: ApplyResult) => void;
}

export function useApplyRevision({ onApplied }: UseApplyRevisionArgs) {
  const [pendingInput, setPendingInput] = useState<ApplyRevisionInput | null>(null);
  const [preview, setPreview] = useState<RevisionPreview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stage 1: load preview.
  const requestApply = useCallback(async (input: ApplyRevisionInput) => {
    setIsLoading(true);
    setError(null);
    try {
      const p = await courseService.previewRevision(input);
      // Short-circuit: if nothing changed, just apply silently.
      if (p.addedNodes === 0 && p.removedNodes === 0 && p.addedEdges === 0 && p.removedEdges === 0) {
        const result = await courseService.applyRevision(input);
        onApplied(result);
        return;
      }
      setPendingInput(input);
      setPreview(p);
    } catch (err: any) {
      setError(err.message || 'Failed to preview revision');
    } finally {
      setIsLoading(false);
    }
  }, [onApplied]);

  // Stage 2: confirm and apply.
  const confirmApply = useCallback(async () => {
    if (!pendingInput) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await courseService.applyRevision(pendingInput);
      setPendingInput(null);
      setPreview(null);
      onApplied(result);
    } catch (err: any) {
      setError(err.message || 'Failed to apply revision');
    } finally {
      setIsLoading(false);
    }
  }, [pendingInput, onApplied]);

  const cancelApply = useCallback(() => {
    setPendingInput(null);
    setPreview(null);
    setError(null);
  }, []);

  return {
    requestApply,
    confirmApply,
    cancelApply,
    preview,           // null when no dialog should show
    isLoading,         // true during preview load OR apply
    error,
  };
}
```

### 5b. Tests

```ts
import { vi } from 'vitest';

const previewRevision = vi.fn();
const applyRevision = vi.fn();
vi.mock('@/services/course', () => ({ courseService: { previewRevision, applyRevision } }));

import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useApplyRevision } from '../useApplyRevision';

describe('useApplyRevision (two-stage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    previewRevision.mockResolvedValue({ addedNodes: 1, removedNodes: 0, addedEdges: 0, removedEdges: 0, articlesToDelete: 0 });
    applyRevision.mockResolvedValue({ addedNodes: 1, removedNodes: 0, deletedArticles: 0 });
  });

  it('requestApply loads preview and exposes it (does not apply yet)', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied }));
    await act(async () => {
      await result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] });
    });
    expect(previewRevision).toHaveBeenCalledTimes(1);
    expect(applyRevision).not.toHaveBeenCalled();
    expect(result.current.preview).toEqual(expect.objectContaining({ addedNodes: 1 }));
    expect(onApplied).not.toHaveBeenCalled();
  });

  it('confirmApply executes and calls onApplied', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    await act(async () => result.current.confirmApply());
    expect(applyRevision).toHaveBeenCalledTimes(1);
    expect(onApplied).toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
  });

  it('cancelApply clears the pending preview without applying', async () => {
    const { result } = renderHook(() => useApplyRevision({ onApplied: vi.fn() }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    act(() => result.current.cancelApply());
    expect(result.current.preview).toBeNull();
    expect(applyRevision).not.toHaveBeenCalled();
  });

  it('short-circuits: no-impact preview applies immediately without showing the dialog', async () => {
    previewRevision.mockResolvedValueOnce({ addedNodes: 0, removedNodes: 0, addedEdges: 0, removedEdges: 0, articlesToDelete: 0 });
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    expect(applyRevision).toHaveBeenCalledTimes(1);
    expect(onApplied).toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
  });

  it('exposes error if preview fails', async () => {
    previewRevision.mockRejectedValueOnce(new Error('preview boom'));
    const { result } = renderHook(() => useApplyRevision({ onApplied: vi.fn() }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    expect(result.current.error).toMatch(/preview boom/);
    expect(applyRevision).not.toHaveBeenCalled();
  });

  it('exposes error if apply fails after preview succeeded', async () => {
    applyRevision.mockRejectedValueOnce(new Error('apply boom'));
    const { result } = renderHook(() => useApplyRevision({ onApplied: vi.fn() }));
    await act(async () => result.current.requestApply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] }));
    await act(async () => result.current.confirmApply());
    expect(result.current.error).toMatch(/apply boom/);
  });
});
```

### 5c. Dialog component

`src/pages/AgenticCourse/components/ApplyRevisionDialog.tsx`:

```tsx
import type { RevisionPreview } from '@/services/course/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface ApplyRevisionDialogProps {
  preview: RevisionPreview | null;   // when null, dialog is closed
  isApplying: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ApplyRevisionDialog({ preview, isApplying, onConfirm, onCancel }: ApplyRevisionDialogProps) {
  if (!preview) return null;

  const lines: string[] = [];
  if (preview.addedNodes > 0) lines.push(`+ ${preview.addedNodes} node${preview.addedNodes === 1 ? '' : 's'}`);
  if (preview.removedNodes > 0) lines.push(`- ${preview.removedNodes} node${preview.removedNodes === 1 ? '' : 's'}`);
  if (preview.addedEdges > 0) lines.push(`+ ${preview.addedEdges} edge${preview.addedEdges === 1 ? '' : 's'}`);
  if (preview.removedEdges > 0) lines.push(`- ${preview.removedEdges} edge${preview.removedEdges === 1 ? '' : 's'}`);
  if (preview.articlesToDelete > 0) {
    lines.push(`⚠ ${preview.articlesToDelete} article${preview.articlesToDelete === 1 ? '' : 's'} will be permanently deleted`);
  }

  return (
    <ConfirmDialog
      open={true}
      title="Apply revision?"
      description={(
        <div className="space-y-1 text-sm">
          {lines.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}
      confirmLabel={isApplying ? 'Applying…' : 'Apply changes'}
      cancelLabel="Cancel"
      onConfirm={onConfirm}
      onCancel={onCancel}
      isConfirming={isApplying}
    />
  );
}
```

(Adapt the prop names to what the actual `ConfirmDialog` exposes — read it first.)

---

## Task 6: Extract `useMapSaveProps` from `useAgenticWorkspace`

**Files:**
- Create: `src/pages/AgenticCourse/hooks/useMapSaveProps.ts`
- Create: `src/pages/AgenticCourse/hooks/__tests__/useMapSaveProps.test.ts`
- Modify: `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts`

**Why:** The 25-line `save` ternary in `useAgenticWorkspace` is the densest piece of logic in a 277-line file. Extracting it shrinks the orchestrator, makes the prop selection unit-testable in isolation, and keeps the file under threshold without further drift.

**Hook signature:**

```ts
interface UseMapSavePropsArgs {
  mapData: MapData | null;
  revisionDraftActive: boolean;
  loadedMapId: string | null;
  loadedCompositeMapId: string | null;
  canSaveTransient: boolean;
  isChildMapSave: boolean;
  saveMap: { isSaving: boolean; saveError: string | null; handleSaveMap: (m: MapData) => void };
  applyHook: { requestApply: (input: ApplyRevisionInput) => void; isLoading: boolean; error: string | null };
  pipeline: { reset: () => void };
  revisionSession: { reset: () => void };
}

export function useMapSaveProps(args: UseMapSavePropsArgs): MapCanvasSaveProps | undefined
```

Returns the same `MapCanvasSaveProps` (or `undefined`) the workspace was building inline. Pure derivation — no hooks of its own beyond `useMemo`.

In `useAgenticWorkspace.ts`, replace the inline ternary with a single call to this hook.

Tests cover all four states: no save, transient save (root), transient save (child), apply-mode save.

---

## Task 7: Wire the dialog into `MapCanvas` (or the workspace)

**Files:**
- Modify: `src/pages/AgenticCourse/index.tsx` (or wherever `MapCanvas` is rendered)
- Modify: `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts` to expose the dialog props

The dialog renders at the page level (sibling to `MapCanvas`), reading `applyHook.preview`, `applyHook.isLoading`, `applyHook.confirmApply`, `applyHook.cancelApply`. Add a top-level `applyDialog` bundle to the workspace return:

```ts
const applyDialog = {
  preview: applyHook.preview,
  isApplying: applyHook.isLoading,
  onConfirm: applyHook.confirmApply,
  onCancel: applyHook.cancelApply,
};
```

In the page:

```tsx
<ApplyRevisionDialog {...ws.applyDialog} />
```

The MapCanvas's `Apply changes` button now calls `applyHook.requestApply(...)` instead of `applyHook.apply(...)`. Update `useMapSaveProps` accordingly.

---

## Task 8: Manual smoke test (Phase 3 verifications)

**Files:** none (manual)

- [ ] **Step 1:** Sandbox redeploys (no schema change in Phase 3, but a Lambda code change in Task 4 means the sandbox needs to push the new bundle).
- [ ] **Step 2:** Open a saved course. Send an edit that REMOVES a node that has an article. Click `Apply changes`. Verify the dialog shows `+ X nodes`, `- 1 node`, `⚠ 1 article will be permanently deleted`. Click `Cancel` — nothing happens, dialog closes. Click `Apply changes` again, click `Apply changes` in the dialog — verify article is gone.
- [ ] **Step 3:** Send an edit that doesn't change anything (same nodes, same labels). Click Apply — verify no dialog shows up; the apply runs silently and refreshes.
- [ ] **Step 4:** Send 10 revision instructions in a row (any small edits) on the same loaded saved map. The 10th should produce a system message "Revision limit reached..." and the canvas should not update. Use `Discard` to start fresh.
- [ ] **Step 5:** Force-test the integrity check: hard to do via the LLM, but conceptually — if the LLM ever produces a cycle or duplicate concept keys, applying should now fail with a clear error message in the save error slot rather than silently corrupting the database.

---

## Self-Review

**Spec coverage check:**

| Spec / review item | Task |
|---|---|
| §6 #4 — Confirmation dialog with deletion preview | Tasks 3 (preview method), 5 (hook), 7 (UI) |
| §6 #5 — Cap revision attempts | Task 4 |
| §6 #6 — Graph integrity pre-save check | Task 2 (validator), Task 3 (wired) |
| Phase 2 review minor #9 — Extract useMapSaveProps | Task 6 |
| §6 #1 — Persist sourceAnalysis | DEFERRED (out of Phase 3 scope) |
| §6 #2 — Surface planner reason | ALREADY DONE in Phase 1/2 |
| §6 #3 — Add unit tests | ALREADY largely covered in Phase 1/2 |
| §6 #7 — Revision counter (optional) | DEFERRED |

---

## Execution Handoff

Same as Phases 1 and 2: subagent-driven, fresh implementer per task, no commits between tasks. Auto mode active.
