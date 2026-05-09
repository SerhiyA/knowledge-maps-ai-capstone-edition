# Agentic Map Editing Spec

> Status: design proposal. Not yet decomposed into TDD tasks.
> Once accepted, a follow-on implementation plan with bite-sized tasks should be produced under `docs/superpowers/plans/` before any code changes.

## 1. Problem

The chat composer is now visible in two situations where the backend has nothing reasonable to do with what the user types.

### Story A — Generated map awaiting save

The Architect returns a freshly generated map. The header shows `Save as Course`. The chat composer is visible. The user wants to nudge the result: *"make the security branch more practical"*, *"replace testing with deployment topics"*, *"use shorter labels"*.

Today's behavior (traced through the code):

1. `useAgenticWorkspace.handleSendMessage` (`src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts:66`) sees `pipeline.sessionId` is set and routes to `pipeline.continuePipeline(message)`.
2. `continuePipeline` calls `continueAgenticPipeline`, which the backend handler (`amplify/functions/agentic-pipeline/handler.ts:83`) translates into `graph.invoke(new Command({ resume: userMessage }), …)`.
3. The graph has no pending interrupt at that point — it ran to `END` after `validator` returned `PASS`. `Command({ resume })` against a graph with no waiting interrupt is at best a no-op and at worst undefined behavior.

Net effect: the user types into a dead-end. The map does not change. The user's only recourse is `New` and starting over.

### Story B — Saved map being viewed

The user opens an already-saved course. The composer is visible. They send *"add a node about Hexagonal Architecture under Structural Patterns"*.

Today's behavior:

1. There is no `pipeline.sessionId` (saved maps don't auto-attach a session).
2. `handleSendMessage` falls through to `pipeline.startFreeFormChat({ topic: message, … })` (line 75).
3. That kicks off `startMapGeneration` end-to-end — IntentRefiner runs against the message as if it were a brand new course brief, Architect regenerates a map *from scratch* using the message as the topic, the saved map is ignored entirely.

Net effect: the saved map is invisible to the agentic pipeline. The user gets a wholly unrelated new map back, and the saved one isn't touched.

### Why both stories collapse to one capability gap

Both flows share the same missing concept: **the system does not know how to revise an existing map in response to a user instruction.** The pipeline today only knows two verbs:

- `startAgenticPipeline` — generate from a topic + brief + (optional) sources.
- `continueAgenticPipeline` — resume a `WaitForInput` interrupt during clarification.

There is no third verb for *"here is a current map and a user instruction; produce a revised map"*. Wiring more frontend code on top of the existing two verbs cannot fix this — both stories need a new backend operation. The two stories then differ only in *where the current map comes from* and *where the revised map goes* (transient session state vs persisted DB rows).

## 2. Current Architecture

### Frontend

- `AgenticCoursePage` is mostly layout.
- `useAgenticWorkspace` orchestrates the workspace:
  - `useLoadCourse` loads existing saved maps.
  - `useAgenticPipeline` manages session state, messages, subscriptions, and start/continue calls.
  - `buildMapFromCourse` converts saved concept-key based rows into numeric `MapData` for the canvas.
  - `parsePipelineMap` converts `resultMapJson` into the same `MapData` shape.
  - `mapData = courseMap ?? pipelineMap`.
- `handleSendMessage` currently does this:
  - Try article refinement first.
  - If a `pipeline.sessionId` exists, call `continuePipeline(message)`.
  - Otherwise start a free-form chat/generation using the message as `topic`.

This is why saved-map edits become new map generation requests: there is no pipeline session, so the message becomes a fresh topic.

### Backend

The LangGraph pipeline is:

`IntentRefiner → optional WaitForInput → optional SourceAnalyst → Architect → Validator → Patcher/Architect loop → END`

Important current behavior:

- `SourceAnalyst` only runs when the state has source material or a reusable vector store and no existing `sourceAnalysis`.
- `Architect` always generates a complete map from the brief/source analysis.
- `Validator` decides `PASS`, `PATCH`, `REJECT_STRUCTURAL`, or `REJECT_QUALITY`. Tier 1 = structural rules, Tier 2 = 8 quality dimensions, Tier 3 = source coverage.
- `Patcher` only repairs validator-identified quality issues. It does not consume user edit instructions.
- `continueAgenticPipeline` resumes a LangGraph interrupt. It is not a general "apply this follow-up edit" operation.

### Persistence

Saved maps:

- `CompositeMap` — course-level map grouping and root metadata.
- `Map` — one root or child map by `conceptKey`.
- `Node` — concept-key based nodes with article/child-map status.
- `Edge` — concept-key based edges.

Generated maps in the pipeline are transient:

- `AgenticSession.resultMapJson`
- `AgenticSession.resultValidationJson`

The UI renders both as `MapData`, but only saved maps have stable database node/edge ids.

### What's already in place that helps

- **Per-session source-analysis caching.** `routeAfterIntentRefiner` (`graph/pipeline.ts:11`) skips `sourceAnalyst` when `state.sourceAnalysis` is already populated. A revision in the same session reuses the analysis for free.
- **Per-course vector store.** `AgenticSession.vectorStoreId` is persisted; saved courses can rehydrate their vector store for a revision session without re-uploading PDFs.
- **`AgenticSession.resultMapJson` as a draft buffer.** The session already holds a transient map separate from persisted `Map`/`Node`/`Edge` rows. Revisions can write here first, and only get committed on explicit user action — natural fit for "preview before apply".
- **The article-refinement precedent.** `useArticleActions.tryArticleRefinement` shows the exact UX/state shape we need: a `pendingArticleRefinement` flag is set after generation; the next chat message is consumed as a refinement instruction instead of a new generation. Map revision can mirror this with a `pendingMapRevision` flag.

### What's structurally missing

1. **No "revise" verb.** `continueAgenticPipeline` is an interrupt-resume primitive. Overloading it for post-completion edits conflates two different lifecycles and will rot fast (any future graph change that adds/removes interrupts breaks revision semantics).
2. **No edit-aware agent.** `Patcher` only consumes `validationResult` (`patcher.ts:21`). It has no parameter for user instruction. The Architect always builds a complete map from a brief and treats `previousMap` as nonexistent.
3. **No "current map" input contract.** Neither `startAgenticPipeline` nor `continueAgenticPipeline` accepts a map. The state's `generatedMap` is only ever produced by Architect/Patcher.
4. **No saved-map → pipeline-state bridge.** `buildMapFromCourse` exists frontend-side but there is no backend equivalent that loads `Map`/`Node`/`Edge` rows into `GeneratedMap`. Saved-map revisions need this loader on the backend so the session doesn't have to trust client-supplied state.
5. **Frontend routing in `handleSendMessage` is binary.** It either continues the session or starts a fresh generation. There's no third branch for "session is completed and a generated map exists" or "no session but a saved map is being viewed".
6. **No "did the agent do what the user asked" check.** Even the existing pipeline has no concept of instruction-compliance — it only knows whether the *map* meets quality rules, not whether it addresses the user's actual ask.

### Constraints worth being explicit about

- **Never silently overwrite saved maps.** Any saved-map revision must produce a *draft* the user explicitly applies. Otherwise a misinterpreted edit destroys hours of curation work and any associated articles.
- **Articles are concept-key-anchored.** When a revision changes node labels, the concept-key derived from the label changes (see `nodeLabelToConceptKey`). Articles attached to old keys are orphaned. Whatever apply-step we build must define what happens to those articles.
- **Source-analysis can be stale.** If the user attached PDFs at course creation and is editing months later, the brief/source analysis may not match what they want now. But re-running source analysis is expensive. The decision to re-run should be explicit (planner) or user-driven, not automatic on every edit.

## 3. Architectural Requirements

1. **Make map revision an explicit backend operation.** Do not overload clarification resume. A completed session and a saved map edit are not LangGraph interrupts.
2. **Unify the two flows around the same revision engine.** The difference between unsaved and saved maps is the source/persistence boundary, not the reasoning process.
3. **Keep a current-map contract.** The backend must receive or load the actual map being edited. The user instruction alone is not enough.
4. **Classify edit scope before choosing agents.** A small instruction should use a surgical edit path. Broad restructuring should use full regeneration.
5. **User intent overrides the validator's curriculum opinions.** When the user explicitly asks for something (more nesting, different branching, fewer/more nodes, a renamed root), the system obeys — the validators exist to keep the unguided LLM honest, not to fight the human. See §5 for the precise policy.
6. **Replace generic validation with instruction-compliance check on focused edits.** The new safety net for user-driven edits is "did we do what was asked", not "does the map satisfy our generic rules".
7. **Use SourceAnalyst only when regeneration needs source grounding.** Small edits should usually not rerun source analysis. Regeneration should reuse existing `sourceAnalysis` when available, or run/reuse source analysis when a vector store exists.
8. **Do not silently mutate saved maps on first response.** The safer UX is "propose revised map → user reviews → save/apply".
9. **Preserve user-visible chat continuity.** Each revision request writes the user message and assistant progress/status messages to `AgenticMessage` so the chat explains what happened.

## 4. Suggested Solution

I'm proposing one primary solution and listing two alternatives for completeness. The trade-offs differ mostly on *how much new pipeline machinery* you want to introduce.

### 4.1 Primary: explicit `reviseAgenticMap` verb with a planner-routed graph branch

Add a third backend verb alongside start/continue:

```ts
reviseAgenticMap(input: {
  sessionId: string
  courseId: string
  instruction: string
  // Source of truth for the "current map" the revision is based on:
  source:
    | { kind: 'transient' }                    // load from AgenticSession.resultMapJson
    | { kind: 'saved'; mapId: string }         // load from Map/Node/Edge rows backend-side
  parentConceptKey?: string | null
  compositeMapId?: string | null
}): Promise<{ status: 'COMPLETED' | 'ERROR'; revisionStrategy?: 'patch' | 'regenerate' }>
```

Why this shape:

- **`source` is a discriminated union, not a free-form `currentMapJson` blob.** Saved maps load backend-side from rows so the server doesn't trust stale client state. Transient revisions hit the session directly. The frontend never has to send the map back.
- **Returning `revisionStrategy`** lets the chat surface "Refining map…" vs "Regenerating map…" so users know whether to expect a small or large change.
- **No `mode` enum.** The discriminated union does the same job with stronger typing.

#### Backend additions

| Component | Location | Responsibility |
|---|---|---|
| `reviseAgenticMap` mutation | `amplify/data/resource.ts` | New AppSync mutation gated by `allow.authenticated()`. |
| Revision branch in handler | `amplify/functions/agentic-pipeline/handler.ts` | Discriminate by an `op: 'revise'` field (or instruction presence) and call `handleRevise` instead of `handleStart`/`handleContinue`. |
| `loadCurrentMap()` | `amplify/functions/agentic-pipeline/utils/loadCurrentMap.ts` (new) | For `kind: 'transient'`, parse `AgenticSession.resultMapJson`. For `kind: 'saved'`, query rows by `mapId` and fold into `GeneratedMap`. |
| `revisionPlanner` agent | `amplify/functions/agentic-pipeline/agents/revisionPlanner.ts` (new) | Inputs: current map, user instruction, brief, `parentConceptKey`, `vectorStoreId` presence. Output: `{ strategy: 'patch' \| 'regenerate', sourceAnalysisNeeded: boolean, reason: string }`. |
| `userEditPatcher` agent | `amplify/functions/agentic-pipeline/agents/userEditPatcher.ts` (new) | Like Patcher, but consumes user instruction in addition to/instead of validator findings. Returns full `GeneratedMap`. |
| Architect prompt extension | `amplify/functions/agentic-pipeline/prompts/architectPrompt.ts` | Optional `previousMap` + `userRevisionInstruction` input. When present, prompt asks Architect to produce a *successor* map that respects the instruction and may borrow good parts of the previous. |
| `instructionComplianceChecker` agent | `amplify/functions/agentic-pipeline/agents/instructionCompliance.ts` (new) | Inputs: original user instruction, previous map, revised map. Output: `{ followed: boolean, addressed: string[], missing: string[], notes: string }`. Writes a chat message summarizing whether the ask was honored. |
| Revision sub-graph | `amplify/functions/agentic-pipeline/graph/pipeline.ts` | A separate compiled graph (or extra branch). Routes per §5 below. Reuses the existing validator/patcher loop on the regenerate path. |

#### Frontend additions

| Component | Change |
|---|---|
| `AgenticPipelineService.reviseMap` | Wraps the new mutation. |
| `useAgenticPipeline.reviseMap` | Calls the service, marks `status='running'`, optimistically appends the user message. |
| `useAgenticWorkspace.handleSendMessage` | New routing layer: if `pipeline.resultMapJson && status === 'completed'` → revise (transient); else if `loadState.status === 'loaded'` → revise (saved, with lazy `getOrCreateRevisionSession`); else fall back to existing start/continue. |
| `useSaveMap` | For saved-map revisions, expose `applyRevision` distinct from `saveRootMap`; the save button label becomes `Apply changes` when a saved-map revision draft exists. |
| `useAgenticWorkspace` derived state | `mapData = pipelineMap ?? courseMap` *only when a revision draft exists*; otherwise keep current `courseMap ?? pipelineMap`. (Inverted preference for the draft.) |

#### Persistence additions (Phase 2 only)

| Component | Change |
|---|---|
| `courseService.applyRevision` | New method: replace `Map`/`Node`/`Edge` rows for a given `mapId`, preserving `articleStatus`/`childMapStatus` for unchanged concept keys, marking new/changed nodes' `articleStatus='EMPTY'`, and either deleting or detaching `Article` rows whose concept keys disappeared. |
| `AGENTIC_PIPELINE_DECISION` log line per apply | So we can audit "user X applied a 'patch' revision that orphaned 3 articles" later. |

#### Why a planner instead of always patching or always regenerating

| Approach | Pros | Cons |
|---|---|---|
| Always full regenerate | Simplest. One agent path. | Wastes tokens; loses the curated structure for tiny edits ("rename node X" shouldn't redo the whole map). |
| Always patch | Cheap. Preserves structure. | A patcher prompt asked to "replace the entire testing branch with deployment" will produce mush — patchers are designed for surgical edits. |
| Heuristic in code (regex on instruction) | No new LLM call. | Brittle. *"Make this completely different but keep the same testing branch"* fools it. |
| Planner agent | Robust. Returns a justification. Decides validator policy too. | One extra LLM call per revision. |

Recommendation: planner. It's one cheap call (Haiku-tier model) and gives observability ("the planner chose `patch` because…").

#### Why not just extend `Patcher` to accept user instructions

You could collapse `Patcher` and `userEditPatcher` into one agent that accepts both `validationResult` and `userInstruction`. Tempting, but:

- The two prompts diverge significantly (validator-fix vs user-edit). Conditional prompts inside one agent become hard to test.
- The validator-loop calls patcher with no user instruction; the revision flow calls it with no validator findings. Forcing one prompt to handle both adds branches.
- Splitting keeps each agent's prompt focused and testable.

Keep them separate. Both produce the same output shape (a full `GeneratedMap`), so the validator/patcher tail of the graph is shared.

### 4.2 Alternative: minimal — reuse Architect with a `previousMap` slot, no planner

Drop the planner and the userEditPatcher. The revision flow becomes:

`loadCurrentMap → architect (with previousMap + userInstruction) → validator → patcher? → instructionCompliance → END`

Pros: smallest diff. One new mutation, one prompt extension, one graph branch.

Cons: every revision is a full Architect call. For "rename node X" this is wasteful and may regress unrelated parts of the map (Architect produces a complete map; nothing forces it to keep the rest stable). User experience for small edits will feel worse than the planner-routed version. Also forces validator-on-everything since there's no patch path to skip.

When this is the right pick: if the timeline is tight and you want *any* working revision flow this week, this is shippable in 1–2 days vs 3–5 for the planner version. Recommend choosing this only if you're willing to upgrade to (4.1) within a sprint.

### 4.3 Alternative: client-side classification, server stays simple

Keep the backend exactly as it is. Make the frontend look at the user's instruction (regex / a tiny client-side classifier) and decide whether to call a new "patch" mutation or just `startAgenticPipeline` again.

Cons: pushes architectural decisions into the client. The frontend now owns the patch-vs-regenerate logic, which is a model decision that will need to evolve. Two clients (web, future mobile) means duplicated logic. Strongly discourage this.

### 4.4 Recommendation

Go with **4.1 (planner-routed)**. The complexity buys real value: cheaper edits, observable decisions, a clean place to set validator policy per revision, and room to evolve the planner without touching the client. The minimal alternative (4.2) is acceptable as a Phase 1 stepping stone if you want a transient-only revision shipped first and the planner introduced in a Phase 1.5.

## 5. Validation Policy on Revisions

This is the most opinionated part of the design and bears spelling out.

The current pipeline runs validators *after* the Architect because the LLM's first draft can violate structural rules without intent. That makes sense for unguided generation. **It does not make sense for user-driven edits**, where the user is explicitly directing the structure: telling the system *"add a fourth level under X"* and then having the validator reject the result for exceeding depth-3 is the opposite of helpful.

### 5.1 The two-mode policy

The planner's `strategy` decision (`patch` vs `regenerate`) doubles as the validator policy decision:

| Path | Tier 1 | Tier 2 | Tier 3 | Patcher loop | Instruction-compliance check |
|---|---|---|---|---|---|
| **Focused patch** (`strategy: 'patch'`) | **skipped** | **skipped** | **skipped** | not invoked | **runs** |
| **Full regeneration** (`strategy: 'regenerate'`) | as today | as today | as today | as today | **runs** |

That is: **focused patches skip all validation entirely**. The user said what they wanted, the userEditPatcher applied it, we're done. No tier checks block the result. No patcher loop second-guesses it. The new safety net is the instruction-compliance check at the end, which confirms the requested change actually happened.

Full regenerations keep current validator behavior because they're producing a whole new map from scratch — at that point the LLM is guessing structure again and the validators are useful guard rails. The instruction-compliance check still runs at the end of regeneration so the user can see whether the regen-driven Architect respected their ask.

### 5.2 Why the planner — not the user — decides the policy

We could let the user opt out of validation explicitly ("force apply this even if it breaks rules"). Pushing this into the planner instead has two advantages:

- **Less cognitive load.** The user shouldn't have to know about Tier 1/2/3 — they're describing what they want, not a validation policy.
- **Single decision point.** Planner classifies scope → that decides agent path → that decides validator policy. One LLM call drives all three. Letting the user override would create a fourth knob (force/auto) that interacts confusingly with the strategy choice.

If experience shows the planner mis-routes (e.g., a request that "feels" small but actually breaks the map's coherence), we can add a fallback: detect that compliance-check returned `followed: true` but the resulting map is so broken (e.g., disconnected) that even integrity-only sanity checks fail. That would be a Phase 3 hardening item, not Phase 1.

### 5.3 Instruction-compliance check details

Schema:

```ts
interface InstructionComplianceResult {
  followed: boolean;          // overall: did the revised map address the instruction?
  addressed: string[];        // which parts of the instruction were honored
  missing: string[];          // which parts weren't (or were partially)
  notes: string;              // free-form explanation for chat
}
```

Behavior:

- Always runs at the end of both patch and regen revision branches.
- Writes a chat message summarizing the result. On `followed: true`, a short confirmation. On `followed: false`, lists `missing` items so the user can decide whether to send a follow-up.
- **Does not auto-loop.** No retry, no patcher kick-off. The user reads the message and decides. Auto-looping risks fighting against user intent or burning tokens on irreconcilable asks.
- Cheap model (Haiku-tier). One LLM call.

### 5.4 Edge cases this policy explicitly accepts

- **Cycles in the graph.** If the user asks for something that produces a cycle (improbable but possible), the focused-patch path will accept it. Renderer would break. We accept that risk because (a) realistically the userEditPatcher LLM won't produce a cycle from a sane instruction, and (b) layering a "but cycles still block" exception into focused-patch defeats the simplicity of the rule.
- **Disconnected graph.** Same. Possible in principle, very unlikely in practice from an LLM given a connected source map and a local edit.
- **Duplicate labels.** Possible if the user asks "add a node about Cohesion" and one already exists. Concept-key collisions would corrupt persistence. *This is the one case I'd flag for re-discussion* — see §8 Open Questions.

If any of these turn out to bite in practice, the cleanest mitigation is to add a thin "graph integrity" pre-save check inside the apply step (Phase 2 frontend), not to reintroduce validators on the patch path.

## 6. Recommended Implementation Route

Three phases. Each phase ends in a state the user can use; nothing is left half-built.

### Phase 1 — Transient revision, end-to-end

Goal: Story A works. The user can revise a generated-but-unsaved map until they're happy, then save.

Backend:

1. Add `reviseAgenticMap` mutation in `amplify/data/resource.ts`. Args: `sessionId`, `courseId`, `instruction`, `parentConceptKey?`, `compositeMapId?`. (Transient-only; no `source` discriminator yet — implied transient.)
2. Add `handleRevise` in `handler.ts`: load `AgenticSession.resultMapJson`, parse it as `GeneratedMap`, call the revision sub-graph.
3. Add `revisionPlanner` agent + prompt. Output schema: `{ strategy: 'patch' | 'regenerate', sourceAnalysisNeeded: boolean, reason: string }`.
4. Add `userEditPatcher` agent + prompt. Input: current map + instruction + brief context. Output: full `GeneratedMap`.
5. Extend Architect prompt to accept optional `previousMap` and `userRevisionInstruction`.
6. Add `instructionComplianceChecker` agent + prompt. Output schema: `InstructionComplianceResult` (§5.3).
7. Build the revision sub-graph per §5.1:
   - **Patch branch**: `loadCurrentMap → revisionPlanner → userEditPatcher → instructionCompliance → END`.
   - **Regen branch**: `loadCurrentMap → revisionPlanner → (sourceAnalyst?) → architect → validator → patcher loop → instructionCompliance → END`.
   - Update `AgenticSession.resultMapJson` and `resultValidationJson` (regen only) on completion.
   - Write progress messages to `AgenticMessage` (preserves chat continuity).
8. If `sourceAnalysisNeeded` and `vectorStoreId` is set and `state.sourceAnalysis` is null, call `sourceAnalystNode` first (regen branch only).

Frontend:

9. `AgenticPipelineService.reviseMap(input)` wrapping the mutation.
10. `useAgenticPipeline.reviseMap(instruction)` — appends local user message, sets `status='running'`, calls service.
11. Update `handleSendMessage` in `useAgenticWorkspace`: if `articles.tryArticleRefinement` returns true → done; else if `pipeline.status === 'completed' && pipeline.resultMapJson` → `pipeline.reviseMap(message)`; else current behavior. (Order matters: article refinement check first, then map revision, then continue, then start.)
12. Surface revision strategy in the chat: when the planner returns `regenerate`, write *"Regenerating map with your changes…"*; when `patch`, *"Applying your edits…"*. Comes for free if Step 7 writes those messages.

Out of scope for Phase 1: saved-map revision, applying revisions to DB rows.

### Phase 2 — Saved-map revision drafts

Goal: Story B works. Opening a saved course and chatting produces a *draft* that the user can apply or discard.

Backend:

1. Extend `reviseAgenticMap` to accept the `source` discriminated union from §4.1.
2. Add `loadCurrentMap` util: for `kind: 'saved'`, query `Map`/`Node`/`Edge` rows by `mapId` and fold into `GeneratedMap`. Reject if the caller doesn't own the course.
3. The revision sub-graph is otherwise unchanged — it doesn't need to know the source kind, only that it received a `currentMap`.

Frontend:

4. New hook (or extension to `useAgenticWorkspace`): `useMapRevisionSession` that lazily creates a session on first revision message for a saved map. Mirror `useArticleActions.getOrCreateSessionId`.
5. Update `handleSendMessage`: if `loadState.status === 'loaded'` and no transient draft exists → call `reviseMap({ source: { kind: 'saved', mapId } })`.
6. Update `useAgenticWorkspace` derived `mapData`: when a revision session has produced `pipelineMap`, prefer it over `courseMap`. Add a banner or chip on the map header: *"Unsaved revision — Apply changes / Discard"*.
7. New action button: `Apply changes`. Replaces `Save as Course` for saved-map drafts.
8. New service method `courseService.applyRevision({ mapId, nodes, edges })` — replaces rows for that map, preserving `articleStatus`/`childMapStatus` for nodes whose concept keys are unchanged. New nodes get `articleStatus='EMPTY'`. Removed concept keys: delete the `Article` rows or null-detach them — recommend hard delete for MVP, with a confirmation dialog when the count > 0.
9. Discard button on the draft banner that calls `pipeline.reset()`.

Out of scope for Phase 2: versioning composite maps, audit log, undo.

### Phase 3 — Hardening

Goal: production-ready behavior under repeated real use.

1. Persist `sourceAnalysis` on the course (or per `compositeMapId`) so revision sessions for saved maps don't have to rerun analysis on first edit.
2. Surface the planner's `reason` in the chat as a small caption ("Chose patch: instruction targets one branch") for transparency.
3. Add unit tests for `revisionPlanner` prompt + parsing, `userEditPatcher` prompt construction, `instructionComplianceChecker` parsing, `loadCurrentMap` row→GeneratedMap conversion, and `applyRevision` row-replacement (especially article preservation/deletion logic).
4. Add a confirmation dialog on `Apply changes` that lists "N articles will be deleted, M nodes will be added" before committing.
5. Cap revision attempts per session (e.g., 10) so a runaway loop doesn't burn tokens silently.
6. Add a thin "graph integrity" pre-save check inside the apply step (acyclic, connected, unique concept keys) — only on apply, not in the patch path itself. This catches the §5.4 edge cases at the persistence boundary without reintroducing the validator into the LLM loop.
7. (Optional) Expose `revisionStrategy` and a `Revisions: 3` counter in the map header for observability.

## 7. Key Design Decisions

1. **One revision engine, two adapters.** Transient and saved differ at the boundary (where the current map comes from, where the result goes), not in the reasoning process. Same planner, same agents, same validator policy.
2. **Planner decides agent path AND validator policy.** Strategy is the single source of truth: `patch` skips all validators, `regenerate` runs them. No separate "validation level" knob.
3. **Instruction-compliance replaces structural validation on the patch path.** The new safety net checks "did we honor the instruction" rather than "does the map follow our rules". This aligns the safety net with what user-driven edits actually need.
4. **Compliance check is advisory, not blocking.** It writes a chat message but never auto-loops or rejects. The user reads it and decides.
5. **Saved-map edits always produce drafts.** Never silently mutates persisted rows. `Apply changes` is an explicit user action.

## 8. Open Questions

1. **Article deletion policy on apply.** Hard-delete vs soft-detach? MVP: hard-delete with confirmation dialog. Long-term: per-course user preference.
2. **Composite map versioning.** Should applying a revision create a new `CompositeMap` row, leaving the old one as history? MVP: no, in-place. Phase 4+: yes, with revert.
3. **Does the planner need to see the full map?** A 50-node map in the prompt is expensive. Consider feeding it just the node labels + edge counts. Validate empirically.
4. **One revision session per course or per map?** Recommend per `mapId` so child-map revisions don't interfere with root-map revisions.
5. **What's the right behavior when the user types into the composer mid-revision?** Queue, ignore, or interrupt? MVP: disable composer while `status === 'running'`.
6. **Duplicate-label edge case (§5.4).** If the user asks "add a node about Cohesion" and one already exists, concept-key collision would corrupt persistence. The cleanest fix is the integrity pre-save check in Phase 3 (item 6). Until then, accept this as a known sharp edge and mention in any user-facing docs.

## 9. Non-Goals

- Do not implement automatic persistence of saved-map edits on chat send.
- Do not use `continueAgenticPipeline` for non-interrupt revision messages.
- Do not make the frontend infer patch vs regeneration. That decision belongs in the backend planner.
- Do not fork a second complete pipeline for saved maps; use adapters around the same revision flow.
- Do not run any validator (Tier 1, 2, or 3) on the focused-patch revision path.
- Do not auto-loop on instruction-compliance failures. Surface and let the user decide.
- Do not introduce a new `RevisionDraft` model in Phase 1 or 2; `AgenticSession.resultMapJson` is sufficient for one active draft per session.
