# Architecture Review Results

> Analyzed on: 2026-05-03 (fourth pass, post-refactor)
> Project: agentic-course-capstone
> Total components analyzed: 18 (3 pages + 1 layout + 14 child components)
> Issues found: 0 open (+ 1 deferred from prior reviews)

## Summary

This codebase is now genuinely clean. All twelve findings from the prior reviews are resolved or deliberately deferred. Pages compose at one consistent abstraction level, the API layer is fully owned by three constructor-injected service classes (`CourseService`, `AgenticPipelineService`, `AuthService`), `LoadCourseState` is a strict per-variant discriminated union, the agent's JSON string is parsed exactly once at the pipeline boundary, the agentic pipeline exposes intent-named entry points (`startNewCourse`, `startChildMap`, `startFreeFormChat`), and the page mounts five panels with the same `<Component {...ws.bundle} />` shape. The only open item is the deliberately-deferred Layout-via-`<Outlet />` pattern (ARCH-01); no new findings surfaced this pass.

## Issues

### ARCH-01 (DEFERRED): Layout composition via `<Outlet />` at the router level

**Status**: Open by deliberate decision. Re-flagged here only because the review framework treats router-level layout as a Medium finding by default; no action requested.

---

## Resolved (verified)

| ID | Title | Verification |
|----|-------|--------------|
| ARCH-02 | Auth SDK called outside the service layer | `grep "aws-amplify/(auth\|data\|storage)" src/` returns matches only inside `src/services/`. |
| ARCH-03 | `useLoadCourse` returned overloaded `course` shape | Hook returns `{ state: LoadCourseState, refresh }` with five strict variants; consumers narrow on `state.status`. |
| ARCH-04 | `PdfSidebarEmbedPdf` mixed plugin lifecycle with rendering | `usePdfViewer` owns the registry/search/scroll lifecycle; `PdfSidebarEmbedPdf` is `Sheet → PdfSidebarHeader + PdfSidebarBody` composition. |
| ARCH-05 | `SelectedNode` shape duplicated across 4 files | Single source: `pages/AgenticCourse/types.ts`. |
| ARCH-06 | `NodeSidebar` boolean prop pair → status union | `ArticleState` discriminated union flows through to `NodeSidebarBody`'s `switch` on `state.status`. |
| ARCH-07 | `MapCanvas` toolbar inlined long button bodies | `SaveButton` and `GenerateAllButton` extracted as named subcomponents. |
| ARCH-08 | `AmplifyAuthenticator` ran `I18n` at module load | Removed; project relies on the Authenticator's English defaults (rule #8). |
| ARCH-09 | Map data round-tripped through JSON in the React tree | `MapCanvas` accepts `map: MapData \| null`; `useAgenticWorkspace` builds `courseMap` directly via `buildMapFromCourse` and parses the pipeline string once via `parsePipelineMap`. `findRootNodeId` operates on the parsed object. |
| ARCH-10 | `LoadCourseState` shared sentinel-empty `LoadedCourse` | `CourseHeader` extracted; `'no-composite-map'` carries `{ header }` only; `'child-map-missing'` carries variant-specific `compositeMapId`/`parentNodeLabels`/`rootMapConceptKey`. Sentinel `''`/empty arrays gone. |
| ARCH-11 | Three sites built pipeline-start payloads independently | `useAgenticPipeline` exposes `startNewCourse`, `startChildMap`, `startFreeFormChat` with typed inputs; private `startPipelineRaw` is the only generic call. All three call sites updated. |
| ARCH-12 | `PdfSidebar` wired with inline prop shaping | `usePdfSidebar` returns memoized `pdfSidebarProps`; page now mounts five panels with identical `{...ws.X}` spread shape. |

## Recommendations Summary

No outstanding items beyond the deliberately-deferred ARCH-01. Future-work signals to watch (not findings, just things that would warrant attention if they grow):

- **`useAgenticPipeline` size** (~250 lines, multiple coherent concerns: subscription lifecycle, file attachments, three start methods, message helpers). Currently coherent enough as one hook; if a fourth start-intent or a second subscription target lands, splitting into `useAgenticSession` + `useFileAttachments` would be the right call.
- **`useArticleActions` 2-minute `setTimeout` fallback** for batch-completion is a reliability hack, not an architectural one — but if "BatchArticleGenerator" message contracts evolve, prefer to drive completion off the session subscription rather than message-text matching.
- **`Course.service.ts:saveRootMap`** is a long, multi-step service method (course + composite map + root map + nodes/edges + asset linking + session linking). It's service-internal and runs as one logical unit, but if any of those steps gain retry/rollback semantics, it's the natural place to split.

None of these are open issues today.

## Architecture Health Score

| Criterion | Score (1-5) | Notes |
|-----------|-------------|-------|
| Single Level of Abstraction | 5 | `MapCanvas` is pure rendering on `MapData`; pages and child components compose named sub-components throughout. |
| Component API Design | 5 | Prop bundles, status unions (`SessionStatus`, `ArticleState`, `LoadCourseState`), and intent-named callbacks. No boolean prop explosions. |
| Data Flow Clarity | 5 | The pipeline string is parsed exactly once at the boundary; `LoadCourseState` is a strict discriminated union; consumers narrow on `state.status` and access only variant-specific fields. |
| API Abstraction Layer | 5 | Three constructor-injected service classes with clean `client` defaults. Verified zero SDK leaks outside `src/services/`. |
| App Layout / Shell | 3 | Unchanged — `AppShell` rendered via `<Outlet />` at router level (ARCH-01, deferred). |
| Code Duplication | 5 | Shared types, shared parse helpers, intent-named pipeline starts, uniform panel spread on the page. |
| Composition Patterns | 5 | `useAgenticWorkspace` returning four prop bundles + `pdfSidebar`; `AgenticWorkspaceLayout` taking `map`/`chat` as `ReactNode` slots; named subcomponents end-to-end. |
| **Overall** | **4.7** | Same as prior pass. Six of seven criteria at 5/5; the only sub-5 is App Layout (deferred ARCH-01). The codebase is at a sustainable clean state — future architectural attention is best spent on new features rather than refactoring what's there. |
