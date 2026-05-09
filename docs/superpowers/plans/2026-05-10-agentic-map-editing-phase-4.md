# Agentic Map Editing — Phase 4 Implementation Plan

> Subagent-driven execution. Tests first; no commits between tasks.

**Goal:** Page reloads during pipeline execution don't lose the session. Both flows survive: (a) new-course generation, (b) saved-map revision.

**Architecture:** Server-side data is already complete (session row, message rows, checkpointer state). What's missing is frontend re-attachment on mount. Move the post-create redirect earlier so the URL holds the courseId mid-generation; on mount, look up the active `AgenticSession` for the courseId via the existing `index('courseId')` GSI; extend `attachToSession` to hydrate React state from the persisted messages + session row.

**Source spec:** discussion in this thread; not in the original `AGENTIC_MAP_EDITING_SPEC.md` (this is a new "session continuity" capability).

**Assumptions locked from user discussion:**
- One active session per course at a time. No multi-user editing concerns.
- Attach on mount only when `status === 'RUNNING'` or `'WAITING_FOR_INPUT'`. Skip `COMPLETED` / `ERROR` (those are finished sessions; new actions create a new session). The completed-but-unapplied-revision-draft loss-on-reload is an accepted edge case.
- No staleness/TTL filter — if a stale RUNNING session exists, attaching to it is acceptable; the watchdog cleanup is separate work.

---

## File Structure

| File | Action | Purpose |
|---|---|---|
| `src/pages/AgenticCourse/hooks/useCourseCreation.ts` | modify | Navigate to `/agentic-course/course/:courseId` immediately after `courseService.createCourse(...)` returns. Today the redirect happens post-save in `useSaveMap`; moving it earlier means the URL holds the courseId during generation. |
| `src/pages/AgenticCourse/hooks/useSaveMap.ts` | modify | Drop the now-redundant `navigate(...)` call (the page is already at that URL). |
| `src/services/agenticPipeline/AgenticPipeline.service.ts` | modify | Add `findActiveSessionForCourse(courseId)` method. |
| `src/services/agenticPipeline/__tests__/AgenticPipeline.service.test.ts` | modify | Tests for the new method. |
| `src/services/agenticPipeline/types.ts` | modify | (If needed) export a `SessionSummary` type for the lookup return. |
| `src/pages/AgenticCourse/hooks/useAgenticPipeline.ts` | modify | Extend `attachToSession` to (a) fetch the session row and seed status/result fields, (b) fetch existing messages via `listAgenticMessageBySessionIdAndCreatedAt` and seed `messages`. |
| `src/pages/AgenticCourse/hooks/__tests__/useAgenticPipeline.test.ts` | modify | Add tests for the hydration behavior. |
| `src/pages/AgenticCourse/hooks/useSessionReattach.ts` | create | New hook: on mount, if `courseId`, call `findActiveSessionForCourse`; if a RUNNING/WAITING_FOR_INPUT session is found, call `pipeline.attachToSession(sessionId)`. Cleans up after itself. |
| `src/pages/AgenticCourse/hooks/__tests__/useSessionReattach.test.ts` | create | Tests for the lookup + attach behavior. |
| `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts` | modify | Compose `useSessionReattach({ courseId: effectiveCourseId, attachToSession: pipeline.attachToSession })`. |

---

## Task 1: Move post-create redirect into `useCourseCreation`

**Why:** Right now after the user submits the Create Course modal, the URL stays at `/create-agentic-course` until the user clicks Save. Pipeline runs in the background under that URL. On reload, the URL has no courseId → impossible to look up the session.

Moving the redirect to fire *immediately after the Course row is created* (before pipeline starts) means the URL has the courseId for the rest of the flow.

**Files:**
- `src/pages/AgenticCourse/hooks/useCourseCreation.ts`
- `src/pages/AgenticCourse/hooks/useSaveMap.ts`

**Steps:**
1. Read `useCourseCreation.ts`. Find where it sets `createdCourseId`. Add `navigate(\`/agentic-course/course/${courseId}\`, { replace: true })` immediately after — pass `navigate` in via the hook's props (mirror the existing pattern; `navigate` is likely already plumbed via `useAgenticWorkspace`).
2. In `useSaveMap.ts`, remove the now-redundant `navigate(...)` call (around line 58).
3. Verify type-check + tests still pass (existing tests should be unaffected because they don't assert on navigation).

**Verification:** `yarn test --run` (77/17 still green); `yarn build`.

---

## Task 2: Add `findActiveSessionForCourse` service method

**Files:**
- `src/services/agenticPipeline/AgenticPipeline.service.ts`
- `src/services/agenticPipeline/__tests__/AgenticPipeline.service.test.ts`

**Behavior:**
- Query `client.models.AgenticSession.listAgenticSessionByCourseId({ courseId })` (the GSI exists per `amplify/data/resource.ts:142`).
- Filter to sessions with status `RUNNING` or `WAITING_FOR_INPUT`.
- Sort descending by `createdAt`.
- Return the first match (most recent) or `null`.

**Method signature:**
```ts
async findActiveSessionForCourse(courseId: string): Promise<{
  sessionId: string;
  status: 'running' | 'waiting_for_input';
  resultMapJson: string | null;
  resultValidationJson: string | null;
  vectorStoreId: string | null;
} | null>
```

(Status downcased to match the existing frontend `SessionStatus` type.)

**Tests:**
- Returns null when no sessions exist for the courseId.
- Returns null when only COMPLETED/ERROR sessions exist.
- Returns the most recent RUNNING session when multiple sessions exist.
- Returns WAITING_FOR_INPUT session.

---

## Task 3: Hydrate `attachToSession` with persisted state

**Why:** Currently `attachToSession` only subscribes to `onUpdate`/`onCreate`. Old messages don't replay into the React state. After reattach, the chat shows blank until something new arrives.

**Files:**
- `src/pages/AgenticCourse/hooks/useAgenticPipeline.ts`
- `src/pages/AgenticCourse/hooks/__tests__/useAgenticPipeline.test.ts`

**Changes to `attachToSession`:**
1. Make it async (it currently isn't). Callers that await it can opportunistically wait for hydration; sync callers (existing call sites) still work because the subscription wiring fires synchronously.
2. After unsubscribing previous subs, fetch the session row (`client.models.AgenticSession.get({ id: sessionId })`).
3. Fetch the messages via the existing GSI `listAgenticMessageBySessionIdAndCreatedAt({ sessionId })`.
4. Seed React state with: `sessionId`, `status` (downcased from session.status), `messages` (sorted by createdAt), `resultMapJson`, `resultValidationJson`, `vectorStoreId`.
5. Then set up the live subscriptions (existing logic).
6. The subscription's `messages` handler already de-dupes by id (`prev.messages.some((m) => m.id === message.id)`) — so any race between hydration and subscription delivery is safe.

**Tests:**
- `attachToSession` hydrates the messages list from the server before subscribing.
- Hydration handles the empty-messages case (new session).
- Existing reviseMap/sessionId tests still pass (they call attachToSession but don't care about hydration).

---

## Task 4: Build `useSessionReattach` hook + wire into workspace

**Files:**
- `src/pages/AgenticCourse/hooks/useSessionReattach.ts`
- `src/pages/AgenticCourse/hooks/__tests__/useSessionReattach.test.ts`
- `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts`

**Hook signature:**
```ts
interface UseSessionReattachArgs {
  courseId: string | undefined;
  attachToSession: (sessionId: string) => Promise<void> | void;
  hasActiveSession: boolean;   // skip lookup if pipeline already has a session attached
}

export function useSessionReattach(args: UseSessionReattachArgs): void
```

**Behavior:**
- On mount (and whenever `courseId` changes), if `courseId` is set and `hasActiveSession === false`, call `agenticPipelineService.findActiveSessionForCourse(courseId)`.
- If a session is returned, call `attachToSession(sessionId)`.
- Use the cancellation-flag pattern (CODE_CONVENTIONS rule 6b) so a fast unmount or courseId change doesn't seed stale state.
- Run only ONCE per courseId — track via a `useRef<Set<string>>` of "already attempted" course IDs to avoid re-running on every render.

**Tests:**
- Calls findActiveSession when courseId is set and no active session.
- Calls attachToSession when a session is returned.
- Skips when courseId is undefined.
- Skips when `hasActiveSession === true` (pipeline already attached).
- Doesn't re-fire on subsequent renders for the same courseId.

**Wire in `useAgenticWorkspace`:**
```ts
useSessionReattach({
  courseId: effectiveCourseId,
  attachToSession: pipeline.attachToSession,
  hasActiveSession: !!pipeline.sessionId,
});
```

Place after `pipeline = useAgenticPipeline()` and `effectiveCourseId` are available.

---

## Task 5: Manual smoke test

- Start a brand-new course generation. Wait until the first IntentRefiner message appears. Reload the browser. Expect: chat shows the message; spinner still spinning if RUNNING; result appears when the pipeline completes.
- Same for saved-map editing: send a revision instruction, wait for "Applying your edits…", reload. Expect: chat preserved, status preserved, result delivered.
- Edge case: reload immediately after a session COMPLETES but before clicking Apply on a Story B draft. Expect: draft is lost (accepted limitation per the assumptions section above). User can resend the revision instruction.

---

## Self-Review

| Spec item | Task |
|---|---|
| New-course generation survives reload | T1 (move redirect) + T4 (lookup on mount) |
| Saved-map editing survives reload | T2 (lookup) + T3 (hydrate) + T4 (wire) |
| Find active session by courseId | T2 |
| Hydrate React state from persisted data | T3 |

All items have a corresponding task.

---

## Execution Handoff

Subagent-driven; auto mode active.
