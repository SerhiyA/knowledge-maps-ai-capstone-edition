# Agentic Map Editing — Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Story B from `AGENTIC_MAP_EDITING_SPEC.md`. User opens a saved course, sends an edit instruction in chat, gets a *draft revision* shown over the canvas with `Apply changes` / `Discard` actions. Apply replaces the persisted `Map`/`Node`/`Edge` rows for that map and writes any required article-deletion side effects.

**Architecture:** The revision sub-graph from Phase 1 stays unchanged. The only new things are: a backend `loadSavedMap(mapId)` loader that reads `Node`/`Edge` rows for a given map, a discriminator on `reviseAgenticMap` (`mapId?` arg → present means saved), a frontend revision-session lifecycle for saved maps (lazy-create on first edit message), draft preference in `useAgenticWorkspace.mapData`, and a `courseService.applyRevision` that reconciles row diffs by concept-key.

**Tech Stack:** Same as Phase 1 — TypeScript, Vitest, LangGraph, Amplify Gen 2, React 19.

**Source spec:** `AGENTIC_MAP_EDITING_SPEC.md` §6 Phase 2.

**Key design decisions locked in (from spec §8 open questions):**
- Discriminator: optional `mapId` arg on the mutation — present → saved, absent → transient. Simpler than a `sourceKind` enum.
- One revision session per `mapId` (not per course) — child-map revisions don't interfere with root-map revisions.
- Article deletion on apply: hard-delete with confirmation dialog when count > 0.
- In-place CompositeMap updates (no versioning).
- Concept-key collision is a known sharp edge — defer to Phase 3 integrity check.

**Critical rules from project memory** (carried from Phase 1):
- Test-first; failing test before implementation.
- New agents/services use dependency injection.
- DO NOT auto-commit between tasks. Each task ends with verification + hand-back.
- New tests go in `__tests__/` folders next to features (per Phase 1 cleanup).

---

## File Structure

### Backend (`amplify/`)

| File | Action | Purpose |
|---|---|---|
| `amplify/data/resource.ts` | modify | Add optional `mapId: a.string()` to `reviseAgenticMap` arguments. |
| `amplify/functions/agentic-pipeline/utils/loadCurrentMap.ts` | modify | Add `loadSavedMap(client, mapId): Promise<GeneratedMap>` that queries `Node` + `Edge` rows by `mapId` and folds into `GeneratedMap` with synthetic numeric ids. |
| `amplify/functions/agentic-pipeline/utils/__tests__/loadCurrentMap.test.ts` | modify | Add tests for `loadSavedMap`. |
| `amplify/functions/agentic-pipeline/handler.ts` | modify | In `handleRevise`, branch on `mapId` arg: present → `loadSavedMap`, absent → `loadTransientMap` (current behavior). |

### Frontend (`src/`)

| File | Action | Purpose |
|---|---|---|
| `src/services/agenticPipeline/types.ts` | modify | Add `mapId?: string \| null` to `ReviseMapInput`. |
| `src/services/agenticPipeline/AgenticPipeline.service.ts` | modify | Pass `mapId` through to mutation. |
| `src/services/agenticPipeline/__tests__/AgenticPipeline.service.test.ts` | modify | Add a test verifying `mapId` is forwarded. |
| `src/pages/AgenticCourse/hooks/useAgenticPipeline.ts` | modify | Extend `reviseMap` action signature to accept `mapId?`. |
| `src/pages/AgenticCourse/hooks/useMapRevisionSession.ts` | create | New hook: lazily creates an `AgenticSession` on first revision against a saved map; mirrors `useArticleActions.getOrCreateSessionId`. |
| `src/pages/AgenticCourse/hooks/__tests__/useMapRevisionSession.test.ts` | create | Hook unit tests. |
| `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts` | modify | (a) Wire `useMapRevisionSession`. (b) New routing branch in `handleSendMessage` for saved-map edits. (c) Invert `mapData` preference when a draft exists (`pipelineMap ?? courseMap` instead of `courseMap ?? pipelineMap`). (d) Expose `revisionDraftActive` flag to children. |
| `src/pages/AgenticCourse/hooks/__tests__/useAgenticWorkspace.test.ts` | modify | Add tests for the saved-map routing branch and the draft-preference inversion. |
| `src/pages/AgenticCourse/components/MapCanvas.tsx` | modify | When `revisionDraftActive`, replace `Save as Course` with `Apply changes` / `Discard`. Show a small "Unsaved revision" chip in the header. |
| `src/pages/AgenticCourse/hooks/useApplyRevision.ts` | create | New hook orchestrating: confirmation dialog → `courseService.applyRevision` → reset draft. |
| `src/services/course/Course.service.ts` | modify | Add `applyRevision({ mapId, compositeMapId, nodes, edges })` method that reconciles rows by concept-key (insert new, keep unchanged, delete removed + their articles). |
| `src/services/course/types.ts` | modify | Add `ApplyRevisionInput` type. |
| `src/services/course/__tests__/Course.service.test.ts` | create | Unit test for `applyRevision`'s diff logic with a mocked client. |

---

## Task 1: Add `mapId` arg to `reviseAgenticMap` mutation

**Files:**
- Modify: `amplify/data/resource.ts`

- [ ] **Step 1:** In the `reviseAgenticMap` block, add `mapId: a.string(),` (optional) under the existing args.

- [ ] **Step 2:** `npx tsc --noEmit -p amplify/tsconfig.json` → expected: clean.

---

## Task 2: Implement `loadSavedMap` in `loadCurrentMap.ts`

**Files:**
- Modify: `amplify/functions/agentic-pipeline/utils/loadCurrentMap.ts`
- Modify: `amplify/functions/agentic-pipeline/utils/__tests__/loadCurrentMap.test.ts`

**Context:** Persisted nodes have string Amplify IDs. `GeneratedMap.MapNode` uses numeric `id`. We assign synthetic ints (1, 2, 3, ...) ordered deterministically (by createdAt then id) so the LLM always sees the same numbering for the same map. Edges then reference the numeric ids.

- [ ] **Step 1: Write failing tests first.** Append to `__tests__/loadCurrentMap.test.ts`:

```ts
import { loadSavedMap } from '../loadCurrentMap';

describe('loadSavedMap', () => {
  function fakeClient(nodes: any[], edges: any[]) {
    return {
      models: {
        Node: {
          listNodeByMapId: vi.fn(async () => ({ data: nodes, nextToken: null })),
        },
        Edge: {
          // Real Amplify uses the hasMany on Map for edges; the loader can use Map.get with selectionSet.
          // For the test, we expose a simpler Edge.list that returns edges for the mapId.
        },
        Map: {
          get: vi.fn(async () => ({ data: { id: 'm1', edges }, })),
        },
      },
    } as any;
  }

  it('folds rows into a GeneratedMap with synthetic numeric ids', async () => {
    const dbNodes = [
      { id: 'n1', label: 'A', description: 'a', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'n2', label: 'B', description: 'b', createdAt: '2026-01-02T00:00:00.000Z' },
    ];
    const dbEdges = [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2', label: 'has' }];
    const client = fakeClient(dbNodes, dbEdges);
    const map = await loadSavedMap(client, 'm1');
    expect(map.nodes).toEqual([
      { id: 1, label: 'A', description: 'a' },
      { id: 2, label: 'B', description: 'b' },
    ]);
    expect(map.edges).toEqual([{ from: 1, to: 2, label: 'has' }]);
  });

  it('throws when the map has no nodes', async () => {
    const client = fakeClient([], []);
    await expect(loadSavedMap(client, 'm1')).rejects.toThrow(/no nodes/i);
  });
});

// And an import for vi at the top if not already there.
```

- [ ] **Step 2: Run** → expected red (`Cannot find export 'loadSavedMap'`).

- [ ] **Step 3: Implement** in `loadCurrentMap.ts`:

```ts
import type { GeneratedMap } from '../graph/state';

export interface SessionWithMap {
  resultMapJson?: string | null;
}

export function loadTransientMap(session: SessionWithMap): GeneratedMap {
  // (existing implementation unchanged)
  if (!session.resultMapJson) {
    throw new Error('No current map on session: cannot revise without a generated map');
  }
  const parsed = JSON.parse(session.resultMapJson);
  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    throw new Error('Session resultMapJson is not a GeneratedMap');
  }
  return parsed as GeneratedMap;
}

interface MinimalAmplifyClient {
  models: {
    Node: {
      listNodeByMapId(args: { mapId: string }, opts?: { nextToken?: string | null }):
        Promise<{ data: any[]; nextToken?: string | null }>;
    };
    Map: {
      get(args: { id: string }, opts?: any): Promise<{ data: any }>;
    };
  };
}

export async function loadSavedMap(client: MinimalAmplifyClient, mapId: string): Promise<GeneratedMap> {
  // Page through nodes (a map can exceed one page).
  const dbNodes: any[] = [];
  let nextToken: string | null | undefined;
  do {
    const page = await client.models.Node.listNodeByMapId({ mapId }, { nextToken });
    dbNodes.push(...(page.data ?? []));
    nextToken = page.nextToken;
  } while (nextToken);

  if (dbNodes.length === 0) {
    throw new Error(`Saved map ${mapId} has no nodes — cannot revise`);
  }

  // Edges via the Map.get selectionSet (Edge has no GSI; the existing pattern in
  // courseService.deleteCompositeMap uses this approach).
  const { data: mapWithEdges } = await client.models.Map.get(
    { id: mapId },
    { selectionSet: ['edges.*', 'id'] } as any,
  );
  const dbEdges = (mapWithEdges as any)?.edges ?? [];

  // Sort nodes deterministically (createdAt then id) so the synthetic numbering
  // is stable across loads.
  dbNodes.sort((a, b) => {
    const ta = a.createdAt ?? '';
    const tb = b.createdAt ?? '';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return (a.id ?? '') < (b.id ?? '') ? -1 : 1;
  });

  const dbIdToInt = new Map<string, number>();
  const nodes = dbNodes.map((n, i) => {
    const intId = i + 1;
    dbIdToInt.set(n.id, intId);
    return { id: intId, label: n.label, description: n.description ?? '' };
  });

  const edges = dbEdges
    .map((e: any) => {
      const from = dbIdToInt.get(e.sourceNodeId);
      const to = dbIdToInt.get(e.targetNodeId);
      if (from == null || to == null) return null;
      return { from, to, label: e.label ?? '' };
    })
    .filter((e: any): e is { from: number; to: number; label: string } => e !== null);

  return { nodes, edges };
}
```

- [ ] **Step 4: Run tests** → expected green.

- [ ] **Step 5: Type-check** `npx tsc --noEmit -p amplify/tsconfig.json`.

---

## Task 3: Branch handler on `mapId` to use `loadSavedMap`

**Files:**
- Modify: `amplify/functions/agentic-pipeline/handler.ts`

- [ ] **Step 1:** Add `mapId?: string` to `AgenticPipelineArgs` and to `ReviseArgs`.

- [ ] **Step 2:** In `handleRevise`, replace the unconditional `loadTransientMap(session)` call with:

```ts
const previousMap = mapId
  ? await loadSavedMap(getAmplifyDataClient(), mapId)
  : loadTransientMap(session);
```

Add `loadSavedMap` to the existing `import { loadTransientMap } from './utils/loadCurrentMap';` line.

- [ ] **Step 3:** Pass `mapId: args.mapId` through the dispatch:

```ts
if (args.instruction) {
  return await handleRevise({
    sessionId,
    instruction: args.instruction,
    courseId: args.courseId ?? '',
    mapId: args.mapId,   // NEW
    parentConceptKey: args.parentConceptKey,
    compositeMapId: args.compositeMapId,
  });
}
```

- [ ] **Step 4:** Type-check + run all backend tests.

---

## Task 4: Extend frontend service to forward `mapId`

**Files:**
- Modify: `src/services/agenticPipeline/types.ts`
- Modify: `src/services/agenticPipeline/AgenticPipeline.service.ts`
- Modify: `src/services/agenticPipeline/__tests__/AgenticPipeline.service.test.ts`

- [ ] **Step 1:** Add `mapId?: string | null` to `ReviseMapInput`.

- [ ] **Step 2:** Failing test — append to the existing test file:

```ts
it('forwards mapId when provided (saved-map revision)', async () => {
  const reviseAgenticMap = vi.fn(async () => ({ data: 'ok' }));
  const fakeClient = { mutations: { reviseAgenticMap } } as any;
  const service = new AgenticPipelineService(fakeClient);

  await service.reviseMap({
    sessionId: 's1',
    courseId: 'c1',
    instruction: 'rename root',
    mapId: 'map-123',
  });

  expect(reviseAgenticMap).toHaveBeenCalledWith(expect.objectContaining({
    mapId: 'map-123',
  }));
});
```

- [ ] **Step 3:** Update `reviseMap` to forward `mapId: input.mapId ?? null`.

- [ ] **Step 4:** Run tests + `yarn build`.

---

## Task 5: Extend `useAgenticPipeline.reviseMap` signature with `mapId`

**Files:**
- Modify: `src/pages/AgenticCourse/hooks/useAgenticPipeline.ts`
- Modify: `src/pages/AgenticCourse/hooks/__tests__/useAgenticPipeline.test.ts`

- [ ] **Step 1: Failing test** — append:

```ts
it('forwards mapId to the service for saved-map revisions', async () => {
  const { result } = renderHook(() => useAgenticPipeline());
  await act(async () => result.current.attachToSession('session-1'));
  await act(async () => {
    await result.current.reviseMap({
      courseId: 'c1',
      instruction: 'rename root',
      mapId: 'map-99',
    });
  });
  expect(agenticPipelineService.reviseMap).toHaveBeenCalledWith(
    expect.objectContaining({ mapId: 'map-99' }),
  );
});
```

- [ ] **Step 2:** Add `mapId?: string` to the `input` parameter type of `reviseMap`. Forward to the service:

```ts
await agenticPipelineService.reviseMap({
  sessionId,
  courseId: input.courseId,
  instruction: input.instruction,
  mapId: input.mapId,
  parentConceptKey: input.parentConceptKey,
  compositeMapId: input.compositeMapId,
});
```

- [ ] **Step 3:** Run tests + `yarn build`.

---

## Task 6: Build `useMapRevisionSession` hook

**Files:**
- Create: `src/pages/AgenticCourse/hooks/useMapRevisionSession.ts`
- Create: `src/pages/AgenticCourse/hooks/__tests__/useMapRevisionSession.test.ts`

**Purpose:** When a saved map is loaded and the user sends a revision message, we lazily create an `AgenticSession` (so we get a `sessionId` for the chat subscription + the revision tracking) and attach it. Mirrors `useArticleActions.getOrCreateSessionId`.

- [ ] **Step 1: Failing test** — `__tests__/useMapRevisionSession.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const createSession = vi.fn(async () => 'rev-session-1');
const attachToSession = vi.fn();

vi.mock('@/services/agenticPipeline', () => ({
  agenticPipelineService: { createSession },
}));

import { useMapRevisionSession } from '../useMapRevisionSession';

describe('useMapRevisionSession', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates and caches a session per mapId on first call', async () => {
    const { result } = renderHook(() => useMapRevisionSession({ courseId: 'c1', attachToSession }));
    let id1 = '';
    let id2 = '';
    await act(async () => { id1 = await result.current.getOrCreateSessionFor('map-1'); });
    await act(async () => { id2 = await result.current.getOrCreateSessionFor('map-1'); });
    expect(id1).toBe('rev-session-1');
    expect(id2).toBe('rev-session-1');
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(attachToSession).toHaveBeenCalledWith('rev-session-1');
  });

  it('creates a separate session for a different mapId', async () => {
    createSession.mockResolvedValueOnce('rev-A').mockResolvedValueOnce('rev-B');
    const { result } = renderHook(() => useMapRevisionSession({ courseId: 'c1', attachToSession }));
    let a = '';
    let b = '';
    await act(async () => { a = await result.current.getOrCreateSessionFor('map-A'); });
    await act(async () => { b = await result.current.getOrCreateSessionFor('map-B'); });
    expect(a).toBe('rev-A');
    expect(b).toBe('rev-B');
    expect(createSession).toHaveBeenCalledTimes(2);
  });

  it('reset() clears the cache', async () => {
    const { result } = renderHook(() => useMapRevisionSession({ courseId: 'c1', attachToSession }));
    await act(async () => { await result.current.getOrCreateSessionFor('map-1'); });
    act(() => result.current.reset());
    await act(async () => { await result.current.getOrCreateSessionFor('map-1'); });
    expect(createSession).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run** → expected red.

- [ ] **Step 3: Implement** `useMapRevisionSession.ts`:

```ts
import { useCallback, useRef } from 'react';
import { agenticPipelineService } from '@/services/agenticPipeline';

interface UseMapRevisionSessionArgs {
  courseId: string | undefined;
  attachToSession: (sessionId: string) => void;
}

export function useMapRevisionSession({ courseId, attachToSession }: UseMapRevisionSessionArgs) {
  // Cache one session per mapId. Child-map revisions don't reuse the root map's session.
  const sessionByMapId = useRef<Map<string, string>>(new Map());

  const getOrCreateSessionFor = useCallback(async (mapId: string): Promise<string> => {
    const cached = sessionByMapId.current.get(mapId);
    if (cached) return cached;
    const sessionId = await agenticPipelineService.createSession({
      threadId: `rev_${mapId}_${Date.now()}`,
      userId: 'local',
      courseId,
    });
    sessionByMapId.current.set(mapId, sessionId);
    attachToSession(sessionId);
    return sessionId;
  }, [courseId, attachToSession]);

  const reset = useCallback(() => {
    sessionByMapId.current.clear();
  }, []);

  return { getOrCreateSessionFor, reset };
}
```

- [ ] **Step 4: Run tests** → expected green.

---

## Task 7: Wire saved-map routing into `useAgenticWorkspace`

**Files:**
- Modify: `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts`
- Modify: `src/pages/AgenticCourse/hooks/__tests__/useAgenticWorkspace.test.ts`

**Behavior to add:**
1. Compose `useMapRevisionSession`.
2. New `handleSendMessage` branch: if `loadState.status === 'loaded'` and the message did not match any earlier branch (article refinement, transient revision, continue) — get/create a revision session for the loaded map's `mapId`, then call `pipeline.reviseMap({ courseId, instruction, mapId, compositeMapId })`.
3. Invert `mapData` preference when `pipeline.resultMapJson` exists for a saved-map revision (i.e., a draft is showing).
4. Expose `revisionDraftActive: boolean` (true when a saved-map session has produced `resultMapJson`).

- [ ] **Step 1: Failing tests.** Add to `__tests__/useAgenticWorkspace.test.ts`. Need new mock surface for the loaded-course state and the new `useMapRevisionSession` hook:

```ts
const getOrCreateSessionFor = vi.fn(async () => 'rev-session-1');
const resetRevisionSession = vi.fn();

vi.mock('../useMapRevisionSession', () => ({
  useMapRevisionSession: () => ({ getOrCreateSessionFor, reset: resetRevisionSession }),
}));
```

Update the existing `useLoadCourse` mock to allow per-test override (same factory/`vi.fn` pattern Phase 1 used for `useAgenticPipeline`):

```ts
const defaultLoadState = { status: 'idle' as const };
const useLoadCourseMock = vi.fn(() => ({ state: defaultLoadState, refresh: vi.fn() }));
vi.mock('../useLoadCourse', () => ({ useLoadCourse: () => useLoadCourseMock() }));
```

In `beforeEach`, reset both mocks. Add tests:

```ts
it('routes saved-map edits through the revision session', async () => {
  // Set up: loaded saved map, no transient pipeline session/result.
  useLoadCourseMock.mockImplementation(() => ({
    state: {
      status: 'loaded',
      course: { courseId: 'c1', compositeMapId: 'cm1', mapId: 'map-99', nodes: [], edges: [] },
    },
    refresh: vi.fn(),
  }));
  useAgenticPipelineMock.mockImplementation(() => ({
    ...defaultPipeline,
    sessionId: null,
    status: 'idle' as const,
    resultMapJson: null,
  }));

  const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
  await act(async () => result.current.chat.onSendMessage('rename root'));

  expect(getOrCreateSessionFor).toHaveBeenCalledWith('map-99');
  expect(reviseMap).toHaveBeenCalledWith(expect.objectContaining({
    courseId: 'c1',
    instruction: 'rename root',
    mapId: 'map-99',
    compositeMapId: 'cm1',
  }));
  expect(startFreeFormChat).not.toHaveBeenCalled();
});

it('exposes revisionDraftActive when a saved-map revision has produced a result', async () => {
  useLoadCourseMock.mockImplementation(() => ({
    state: { status: 'loaded', course: { courseId: 'c1', compositeMapId: 'cm1', mapId: 'map-99', nodes: [], edges: [] } },
    refresh: vi.fn(),
  }));
  useAgenticPipelineMock.mockImplementation(() => ({
    ...defaultPipeline,
    sessionId: 'rev-session-1',
    status: 'completed' as const,
    resultMapJson: JSON.stringify({ nodes: [{ id: 1, label: 'New Root', description: '' }], edges: [] }),
  }));
  const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
  expect(result.current.revisionDraftActive).toBe(true);
  // Draft preferred over saved courseMap.
  expect(result.current.map.map?.nodes[0].label).toBe('New Root');
});
```

- [ ] **Step 2: Run** → red.

- [ ] **Step 3: Implement** in `useAgenticWorkspace.ts`:
  - Import and call `useMapRevisionSession({ courseId, attachToSession: pipeline.attachToSession })`.
  - In `handleSendMessage`, AFTER article-refinement and transient-revision branches but BEFORE the `pipeline.sessionId` continue branch, insert:
    ```ts
    const loadedMapId =
      loadState.status === 'loaded' ? loadState.course.mapId : null;
    if (loadedMapId && effectiveCourseId) {
      const sessionId = await revisionSession.getOrCreateSessionFor(loadedMapId);
      // Use the action directly — `pipeline.reviseMap` reads sessionId from state which
      // attachToSession just set. (Phase 1's attachToSession adaptation makes this safe.)
      pipeline.reviseMap({
        courseId: effectiveCourseId,
        instruction: message,
        mapId: loadedMapId,
        compositeMapId: loadedCourseCompositeMapId,
      });
      return;
    }
    ```
  - Compute `revisionDraftActive` and invert `mapData` preference:
    ```ts
    const revisionDraftActive =
      loadState.status === 'loaded' && !!pipeline.resultMapJson && !!pipeline.sessionId;
    const mapData = revisionDraftActive ? (pipelineMap ?? courseMap) : (courseMap ?? pipelineMap);
    ```
  - Add `revisionDraftActive` to the returned object.

- [ ] **Step 4: Run tests** + `yarn build`.

---

## Task 8: Add `applyRevision` method to `Course.service.ts`

**Files:**
- Modify: `src/services/course/Course.service.ts`
- Modify: `src/services/course/types.ts`
- Create: `src/services/course/__tests__/Course.service.test.ts`

**Behavior:**
- Compute concept-key sets for `oldNodes` (current rows for `mapId`) and `newNodes` (revised map).
- INSERT new concept keys (with `articleStatus='EMPTY'`).
- UPDATE labels/descriptions for kept concept keys (concept key matches but label tweaked? Actually since concept-key derives from label, kept means same label. Skip update. Description can change without changing the key — apply it.).
- DELETE old concept keys not in new (cascade: also delete their `Article` rows for that compositeMap+conceptKey).
- For edges: same set-diff approach by `(from-concept-key, to-concept-key)` tuples.

The full implementation is sizeable. Tests focus on the diff logic; integration is verified manually in Task 11.

- [ ] **Step 1: Failing test.** Create `__tests__/Course.service.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { CourseService } from '../Course.service';
import type { MapNode, MapEdge } from '@/pages/AgenticCourse/components/mapFlowLayout';

function fakeClient(opts: { existingNodes?: any[]; existingEdges?: any[]; existingArticles?: any[] } = {}) {
  const calls = {
    nodeCreate: [] as any[],
    nodeUpdate: [] as any[],
    nodeDelete: [] as any[],
    edgeCreate: [] as any[],
    edgeDelete: [] as any[],
    articleDelete: [] as any[],
  };
  return {
    calls,
    client: {
      models: {
        Node: {
          listNodeByMapId: vi.fn(async () => ({ data: opts.existingNodes ?? [], nextToken: null })),
          create: vi.fn(async (n: any) => { calls.nodeCreate.push(n); return { data: { id: `new-${n.conceptKey}` } }; }),
          update: vi.fn(async (n: any) => { calls.nodeUpdate.push(n); return { data: n }; }),
          delete: vi.fn(async ({ id }: any) => { calls.nodeDelete.push(id); return {}; }),
        },
        Map: {
          get: vi.fn(async () => ({ data: { id: 'm1', edges: opts.existingEdges ?? [] } })),
        },
        Edge: {
          create: vi.fn(async (e: any) => { calls.edgeCreate.push(e); return { data: { id: `new-edge` } }; }),
          delete: vi.fn(async ({ id }: any) => { calls.edgeDelete.push(id); return {}; }),
        },
        Article: {
          listArticleByCompositeMapIdAndConceptKey: vi.fn(async ({ conceptKey }: any) => ({
            data: (opts.existingArticles ?? []).filter((a) => a.conceptKey === conceptKey.eq),
          })),
          delete: vi.fn(async ({ id }: any) => { calls.articleDelete.push(id); return {}; }),
        },
      },
    } as any,
  };
}

describe('CourseService.applyRevision', () => {
  it('inserts new concept keys and deletes removed ones', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'a', label: 'A', description: '', mapId: 'm1' },
      { id: 'n2', conceptKey: 'b', label: 'B', description: '', mapId: 'm1' },
    ];
    const newNodes: MapNode[] = [
      { id: 1, label: 'A', description: '' },        // kept
      { id: 2, label: 'C', description: '' },        // new
    ];
    const newEdges: MapEdge[] = [{ from: 1, to: 2, label: 'has' }];
    const { client, calls } = fakeClient({ existingNodes });
    const service = new CourseService(client);
    await service.applyRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: newNodes, edges: newEdges });
    // 'C' is new; 'B' is removed.
    expect(calls.nodeCreate.map((n) => n.conceptKey)).toContain('c');
    expect(calls.nodeDelete).toContain('n2');
  });

  it('hard-deletes articles attached to removed concept keys', async () => {
    const existingNodes = [
      { id: 'n1', conceptKey: 'gone', label: 'Gone', description: '', mapId: 'm1' },
    ];
    const existingArticles = [{ id: 'art1', conceptKey: 'gone', compositeMapId: 'cm1' }];
    const { client, calls } = fakeClient({ existingNodes, existingArticles });
    const service = new CourseService(client);
    await service.applyRevision({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] });
    expect(calls.articleDelete).toContain('art1');
  });
});
```

- [ ] **Step 2: Run** → red (`applyRevision is not a function`).

- [ ] **Step 3: Implement** in `Course.service.ts` (and add `ApplyRevisionInput` to `types.ts`):

```ts
export interface ApplyRevisionInput {
  mapId: string;
  compositeMapId: string;
  nodes: MapNode[];
  edges: MapEdge[];
}
```

Add to `CourseService`:

```ts
async applyRevision(input: ApplyRevisionInput): Promise<{ deletedArticles: number; addedNodes: number; removedNodes: number }> {
  const { mapId, compositeMapId, nodes: newNodes, edges: newEdges } = input;
  const now = new Date().toISOString();

  // Load current state.
  const oldNodes: any[] = [];
  let nextToken: string | null | undefined;
  do {
    const page = await this.client.models.Node.listNodeByMapId({ mapId }, { nextToken });
    oldNodes.push(...((page as any).data ?? []));
    nextToken = (page as any).nextToken;
  } while (nextToken);
  const { data: mapWithEdges } = await this.client.models.Map.get(
    { id: mapId },
    { selectionSet: ['edges.*', 'id'] } as any,
  );
  const oldEdges: any[] = (mapWithEdges as any)?.edges ?? [];

  // Index by concept key.
  const newKeyToNode = new Map<string, MapNode>();
  for (const n of newNodes) newKeyToNode.set(nodeLabelToConceptKey(n.label), n);
  const oldKeyToRow = new Map<string, any>();
  for (const r of oldNodes) oldKeyToRow.set(r.conceptKey, r);

  const oldKeys = new Set(oldKeyToRow.keys());
  const newKeys = new Set(newKeyToNode.keys());

  // Removals: in old, not in new.
  let deletedArticles = 0;
  for (const k of oldKeys) {
    if (newKeys.has(k)) continue;
    const row = oldKeyToRow.get(k);
    // Delete articles attached to this concept key in this composite.
    const { data: arts } = await this.client.models.Article.listArticleByCompositeMapIdAndConceptKey({
      compositeMapId,
      conceptKey: { eq: k },
    });
    for (const a of (arts ?? []) as any[]) {
      await this.client.models.Article.delete({ id: a.id });
      deletedArticles++;
    }
    await this.client.models.Node.delete({ id: row.id });
  }

  // Additions: in new, not in old.
  const newKeyToDbId = new Map<string, string>();
  for (const k of newKeys) {
    if (oldKeys.has(k)) {
      newKeyToDbId.set(k, oldKeyToRow.get(k).id);
      continue;
    }
    const n = newKeyToNode.get(k)!;
    const { data: created } = await this.client.models.Node.create({
      mapId,
      compositeMapId,
      conceptKey: k,
      label: n.label,
      description: n.description,
      articleStatus: 'EMPTY',
      childMapStatus: 'EMPTY',
      createdAt: now,
      updatedAt: now,
    } as any);
    newKeyToDbId.set(k, (created as any)?.id ?? '');
  }

  // Edge diff (by (from-key, to-key) tuple).
  const intIdToKey = new Map<number, string>();
  for (const n of newNodes) intIdToKey.set(n.id, nodeLabelToConceptKey(n.label));
  const newEdgeTuples = new Set(newEdges.map((e) => `${intIdToKey.get(e.from)}::${intIdToKey.get(e.to)}`));
  const oldEdgeTuples = new Map<string, string>(); // tuple -> dbId
  for (const e of oldEdges) {
    const fromKey = oldNodes.find((n) => n.id === e.sourceNodeId)?.conceptKey;
    const toKey = oldNodes.find((n) => n.id === e.targetNodeId)?.conceptKey;
    if (fromKey && toKey) oldEdgeTuples.set(`${fromKey}::${toKey}`, e.id);
  }
  // Delete edges that no longer exist.
  for (const [tuple, dbId] of oldEdgeTuples) {
    if (!newEdgeTuples.has(tuple)) await this.client.models.Edge.delete({ id: dbId });
  }
  // Insert new edges.
  for (const e of newEdges) {
    const fromKey = intIdToKey.get(e.from)!;
    const toKey = intIdToKey.get(e.to)!;
    if (oldEdgeTuples.has(`${fromKey}::${toKey}`)) continue;
    await this.client.models.Edge.create({
      mapId,
      sourceNodeId: newKeyToDbId.get(fromKey),
      targetNodeId: newKeyToDbId.get(toKey),
      label: e.label,
      createdAt: now,
      updatedAt: now,
    } as any);
  }

  return {
    deletedArticles,
    addedNodes: [...newKeys].filter((k) => !oldKeys.has(k)).length,
    removedNodes: [...oldKeys].filter((k) => !newKeys.has(k)).length,
  };
}
```

- [ ] **Step 4: Run tests** + `yarn build`.

---

## Task 9: Build `useApplyRevision` orchestration hook + confirmation dialog

**Files:**
- Create: `src/pages/AgenticCourse/hooks/useApplyRevision.ts`
- Create: `src/pages/AgenticCourse/hooks/__tests__/useApplyRevision.test.ts`

**Purpose:** Encapsulates the apply flow: confirm-if-articles-affected → call `courseService.applyRevision` → reset draft (`pipeline.reset()` + `revisionSession.reset()`) → trigger course refresh.

For Phase 2, the confirmation dialog uses the existing `ConfirmDialog` component (already in the repo, used by the delete buttons).

- [ ] **Step 1: Failing test** verifying:
  - `applyRevision` is called with the correct args
  - On success, `pipeline.reset()` and the passed `onApplied` callback are called
  - On error, `error` state is set

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const applyRevision = vi.fn(async () => ({ deletedArticles: 0, addedNodes: 1, removedNodes: 0 }));
vi.mock('@/services/course', () => ({ courseService: { applyRevision } }));

import { useApplyRevision } from '../useApplyRevision';

describe('useApplyRevision', () => {
  beforeEach(() => vi.clearAllMocks());

  it('calls applyRevision and onApplied on success', async () => {
    const onApplied = vi.fn();
    const { result } = renderHook(() => useApplyRevision({ onApplied }));
    await act(async () => {
      await result.current.apply({
        mapId: 'm1', compositeMapId: 'cm1',
        nodes: [{ id: 1, label: 'A', description: '' }],
        edges: [],
      });
    });
    expect(applyRevision).toHaveBeenCalledWith({
      mapId: 'm1', compositeMapId: 'cm1',
      nodes: [{ id: 1, label: 'A', description: '' }],
      edges: [],
    });
    expect(onApplied).toHaveBeenCalledWith({ deletedArticles: 0, addedNodes: 1, removedNodes: 0 });
  });

  it('exposes error on service failure', async () => {
    applyRevision.mockRejectedValueOnce(new Error('boom'));
    const { result } = renderHook(() => useApplyRevision({ onApplied: vi.fn() }));
    await act(async () => {
      await result.current.apply({ mapId: 'm1', compositeMapId: 'cm1', nodes: [], edges: [] });
    });
    expect(result.current.error).toMatch(/boom/);
  });
});
```

- [ ] **Step 2: Implement** `useApplyRevision.ts`:

```ts
import { useCallback, useState } from 'react';
import { courseService } from '@/services/course';
import type { ApplyRevisionInput } from '@/services/course/types';

interface ApplyResult {
  deletedArticles: number;
  addedNodes: number;
  removedNodes: number;
}

interface UseApplyRevisionArgs {
  onApplied: (result: ApplyResult) => void;
}

export function useApplyRevision({ onApplied }: UseApplyRevisionArgs) {
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(async (input: ApplyRevisionInput) => {
    setIsApplying(true);
    setError(null);
    try {
      const result = await courseService.applyRevision(input);
      onApplied(result);
    } catch (err: any) {
      setError(err.message || 'Failed to apply revision');
    } finally {
      setIsApplying(false);
    }
  }, [onApplied]);

  return { apply, isApplying, error };
}
```

- [ ] **Step 3: Run tests.**

---

## Task 10: Wire `Apply changes` / `Discard` UX into `MapCanvas`

**Files:**
- Modify: `src/pages/AgenticCourse/components/MapCanvas.tsx`
- Modify: `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts` (to pass through the new save props)

**Behavior:** When `revisionDraftActive` is true, the existing `Save as Course` slot in `MapCanvas` shows two buttons instead: `Apply changes` (primary) and `Discard` (secondary). A small "Unsaved revision" chip appears in the header next to the verdict.

The simplest extension: change `MapCanvasSaveProps` to accept an optional `mode: 'create' | 'apply'` and an optional `onDiscard`. The save callback's signature stays the same; the label/style/extra-button rendering branches on `mode`.

- [ ] **Step 1:** Extend `MapCanvasSaveProps` with `mode?: 'create' | 'apply'` and `onDiscard?: () => void`. Default `mode` to `'create'` for backward compat.

- [ ] **Step 2:** In `SaveButton` (currently inside `MapCanvas.tsx`), branch:
  - If `mode === 'apply'`: render two buttons — `Apply changes` (primary) and `Discard` (ghost). A small text/chip "Unsaved revision" appears in the header (insert in the existing header div near `VerdictBadge`).
  - Else: existing `Save as Course` / `Save Child Map` behavior.

- [ ] **Step 3:** In `useAgenticWorkspace.ts`, when `revisionDraftActive`, pass:
  ```ts
  save: {
    mode: 'apply',
    label: 'Apply changes',
    isSaving: applyHook.isApplying,
    error: applyHook.error,
    onSave: () => mapData && applyHook.apply({ mapId: loadedMapId!, compositeMapId, nodes: mapData.nodes, edges: mapData.edges }),
    onDiscard: () => { pipeline.reset(); revisionSession.reset(); },
  }
  ```
  Replace the existing `canSave` derivation: `revisionDraftActive` is now another path to showing a save button, distinct from the existing transient-save path.

- [ ] **Step 4:** Hook `useApplyRevision` into `useAgenticWorkspace` with `onApplied: () => loadedCourse.refresh()` so the saved-map view refreshes from DB after apply.

- [ ] **Step 5:** Verify in `useAgenticWorkspace.test.ts` (extend the existing tests) that `revisionDraftActive` produces a `save` prop with `mode: 'apply'`.

- [ ] **Step 6:** `yarn test --run` + `yarn build`.

---

## Task 11: Manual smoke test (Story B end-to-end)

**Files:** none (manual)

- [ ] **Step 1:** Sandbox redeploys to pick up the `mapId` arg on the mutation.

- [ ] **Step 2:** Open an existing saved course (`/agentic-course/course/<courseId>`).

- [ ] **Step 3:** Confirm the chat composer is visible with no session.

- [ ] **Step 4:** Send a patch-style edit: `"add a node about Hexagonal Architecture under Structural Patterns"`. Verify:
  - Chat shows `RevisionPlanner: Applying your edits...` → `UserEditPatcher: Edits applied: N nodes...` → `InstructionCompliance: Confirmed...`.
  - The map canvas updates to show the revised structure.
  - The header now shows `Apply changes` and `Discard` instead of nothing-or-`Save as Course`.

- [ ] **Step 5:** Click `Discard` — canvas reverts to the saved map; chat composer is reset.

- [ ] **Step 6:** Send the edit again, then click `Apply changes`. If any articles would be deleted (only when removing nodes), expect a confirmation dialog. After apply:
  - The course view refreshes from DB.
  - The new nodes appear with `articleStatus: EMPTY`.
  - Removed concept keys are gone.

- [ ] **Step 7:** Re-open the course in a new browser tab — verify persistence is correct.

---

## Self-Review

**Spec coverage check (against `AGENTIC_MAP_EDITING_SPEC.md` §6 Phase 2):**

| Spec item | Task |
|---|---|
| 1. Extend `reviseAgenticMap` to accept saved-source | Task 1 |
| 2. `loadCurrentMap` for `kind: 'saved'` | Task 2 |
| 3. Sub-graph unchanged | (no task — verified by reusing Phase 1's graph) |
| 4. `useMapRevisionSession` lazy-create per map | Task 6 |
| 5. `handleSendMessage` saved-map branch | Task 7 |
| 6. Prefer pipelineMap over courseMap when draft exists | Task 7 |
| 7. `Apply changes` button replaces `Save as Course` for drafts | Task 10 |
| 8. `courseService.applyRevision` with article preservation | Task 8 |
| 9. Discard button → `pipeline.reset()` | Task 10 |

All Phase 2 spec items have a corresponding task.

---

## Execution Handoff

Same approach as Phase 1: subagent-driven, fresh implementer per task, no commits between tasks. Auto mode active.
