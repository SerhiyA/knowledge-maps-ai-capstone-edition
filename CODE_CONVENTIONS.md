# Code Conventions

Living styleguide for this repo. Each entry records a convention that has been explicitly agreed during work on the project. Add a new entry whenever a rule is decided so future sessions can rely on it without rediscovering the reasoning.

> Format: each rule has **Rule**, **Why**, **How to apply** (with example where useful). Keep entries tight; this file is meant to be skimmed.

---

## Naming

### 1. No Hungarian `I`-prefix on TypeScript interfaces

**Rule**: Interfaces and types use plain PascalCase names — no `I` prefix.

**Why**: TypeScript already distinguishes types from values at the type level; the `I` prefix conveys nothing the compiler doesn't. The TypeScript team itself recommends against it.

**How to apply**:
- ✅ `CourseAsset`, `LoadedMap`, `SaveResult`
- ❌ `ICourseAsset`, `IUserSession`

### 1a. `T`-prefix is reserved for thin Amplify-schema aliases

**Rule**: A `T`-prefix is allowed (and required) only for type aliases of an Amplify-generated `Schema['<Model>']['type']` (or trivial `Pick`/`Omit` of one). Every other type stays PascalCase with no prefix per Rule 1.

**Why**: This is a deliberate exception to Rule 1's anti-Hungarian principle, kept because hand-written domain types share concept names with their Amplify wire counterparts (e.g., the curated `CourseAsset` interface in `services/course/types.ts` vs the raw `Schema['CourseAsset']['type']` row). The T-prefix disambiguates the two without forcing every consumer to import-rename. Without the prefix the names collide and consumers can't tell which shape they got.

**How to apply**:
- ✅ `export type TCourse = Schema['Course']['type']` (in `src/types/amplifyDataSchema.ts`)
- ✅ `export type TNodePayload = Omit<Schema['Node']['type'], 'map' | 'id'>` (in `amplify/functions/_shared/types/index.ts`)
- ✅ `export interface LoadedMap { … }` (hand-written domain type — no prefix)
- ❌ `export type TLoadedMap = …` (not a schema alias — drop the `T`)
- ❌ `export type Course = Schema['Course']['type']` (schema alias — must be `TCourse`)

The prefix is opt-in *for schema aliases only*. If you're tempted to add a `T` to a hand-written interface to "match the others," you've misread the rule — the prefix is not a domain marker, it's a wire-shape marker.

### 1b. File naming

**Rule**: Files are named for what they contain.

| Kind | Pattern | Example |
|---|---|---|
| Service class | `<Domain>.service.ts` | `Course.service.ts`, `AgenticPipeline.service.ts` |
| Service barrel | `index.ts` | `services/course/index.ts` |
| Service types | `types.ts` | `services/course/types.ts` |
| Pure util | `<thing>.utils.ts` | `htmlSanitize.utils.ts`, `highlightCode.utils.ts` |
| Hook | `use<Thing>.ts` | `useAgenticPipeline.ts`, `useLoadCourse.ts` |
| React component | `<PascalCase>.tsx` | `MapCanvas.tsx`, `EntityCard.tsx` |
| shadcn primitive | `<lowercase>.tsx` (matches shadcn-cli output) | `button.tsx`, `dialog.tsx` |
| Layout file | `<PascalCase>.tsx` under `src/layouts/` | `AppShell.tsx` |
| Page entry | `<PascalCase>.tsx` or `index.tsx` under `src/pages/<Page>/` | `DashboardPage.tsx`, `pages/AgenticCourse/index.tsx` |

**Why**: Predictable lookup. `grep` for `*.service.ts` finds every service; `grep` for `use*.ts` under `pages/` finds every page-local hook.

**Exceptions**:
- Re-exports of cross-boundary code may keep the upstream name (e.g., `src/utils/nodeLabelToConceptKey.ts` re-exports the backend version — see Rule 10a).
- `client-logger.ts` and similar single-purpose modules don't take `.utils.ts` because they export a class/instance, not pure functions.

---

## Module organization

### 2. Service files contain behavior only — types live in `types.ts`

**Rule**: Within a service module (e.g., `src/services/course/`), the `.service.ts` file holds the class and any service-internal helpers. All exported types — domain shapes, method inputs, return shapes — live in a sibling `types.ts`. An `index.ts` barrel re-exports both.

**Why**: Types are domain shapes consumed by hooks and components, not service-private contracts. Splitting keeps the service file scannable as pure logic and gives consumers a single, predictable place to find any type.

**How to apply**:
```
src/services/<domain>/
  <Domain>.service.ts   # class + private helpers, imports from ./types
  types.ts              # all exported types
  index.ts              # barrel: exports from both
```

Example: `src/services/course/Course.service.ts` (class), `src/services/course/types.ts` (`CourseAsset`, `LoadedMap`, `SaveRootMapInput`, …), `src/services/course/index.ts` (barrel).

### 2a. File placement matrix

**Rule**: Use this table to decide where a new file goes. Default to the most-local location; promote up only when actually shared.

| You're adding… | Used by 1 page only | Reused across pages |
|---|---|---|
| React component | `src/pages/<Page>/components/<Component>.tsx` | `src/components/<Component>.tsx` |
| Hook | `src/pages/<Page>/hooks/use<Thing>.ts` | `src/hooks/use<Thing>.ts` (folder created on first need) |
| Domain type | `src/pages/<Page>/types.ts` | `src/services/<domain>/types.ts` (if owned by a service) or `src/types/` (cross-cutting) |
| Pure util | `src/pages/<Page>/<thing>.ts` | `src/utils/<thing>.utils.ts` |
| shadcn UI primitive | n/a — primitives are by definition shared | `src/components/ui/<name>.tsx` |
| Layout shell | n/a | `src/layouts/<Name>.tsx` |
| Service | n/a — services are global facades | `src/services/<domain>/` |

**Why**: Page-local code stays with the page that owns it, so deletions and refactors are scoped. Promoting too early bloats `src/components/` with one-off pieces.

**Promotion trigger**: A file is promoted to a shared location only when a *second* consumer outside the current page actually exists. "Might be useful elsewhere" is not enough.

### 2b. shadcn-cli owns `src/components/ui/` and `src/lib/utils.ts` — don't put feature code there

**Rule**:
- `src/components/ui/` holds shadcn-style primitives only (Button, Dialog, Sheet, Tabs, Textarea, Resizable, FormField). Domain-aware shared components (EntityCard, PageContainer, AmplifyAuthenticator) live one level up in `src/components/`.
- `src/lib/utils.ts` holds shadcn's `cn()` (and similar zero-domain helpers it generates). Feature utilities go in `src/utils/<thing>.utils.ts`.

**Why**: Both locations are addressed by `components.json` and the `shadcn-cli` add flow. Mixing in domain components or feature utilities breaks that flow, blurs the "no-context primitive" boundary, and makes `cn` harder to find.

**How to apply**:
- ✅ Add `Slider` (a generic primitive) to `src/components/ui/slider.tsx`.
- ❌ Add `CourseCard` to `src/components/ui/` — put it in `src/components/CourseCard.tsx` (or page-local if only one page uses it).
- ❌ Add `formatPrice()` to `src/lib/utils.ts` — put it in `src/utils/formatPrice.utils.ts`.

---

## Architecture layering

### 3. Services own all external SDK calls (Facade)

**Rule**: No file outside `src/services/` may import `aws-amplify/data`, `aws-amplify/storage`, `generateClient`, or call `client.models.X` / `client.mutations.X` directly. Hooks and components consume service methods.

**Why**: One owner of the SDK contract. Backend swaps, auth-header changes, retry/caching policies are all single-file changes. Tests can substitute the client through constructor injection.

**How to apply**:
- Need a new data operation? Add a method to the relevant service.
- Verify with `grep -rn "generateClient<Schema>\|aws-amplify/storage\|client\.models\|client\.mutations" src/` — only `src/services/` should match.

### 4. Services are classes with a default-injected client

**Rule**: A service is a class whose constructor accepts the underlying client (Amplify generated client, fetch wrapper, etc.) with a sensible default. Production code uses an exported singleton instance; tests construct a new instance with a mock client.

**Why**: Testability without DI containers; explicit dependency surface; no module-level mutable state.

**How to apply**:
```ts
export class CourseService {
  constructor(private client: AmplifyClient = generateClient<Schema>()) {}
  // ...
}
export const courseService = new CourseService();
```

### 5. Hooks adapt services into React state

**Rule**: Hooks contain `useState`, `useEffect`, subscription/lifecycle cleanup, and call service methods for I/O. Hooks do not import SDKs or call HTTP/Amplify directly.

**Why**: Hooks become thin and predictable; services can power React, tests, or future non-React code without rewrites.

### 6. Components consume hooks and callbacks, not services directly

**Rule**: Presentation components receive data via props/hooks and emit user intent via callbacks. They don't call services and don't trigger page-level side effects (navigation, reload, alerts).

**Why**: Pure rendering = predictable, testable, reusable. Routing and persistence are orchestration concerns and belong to the page (or a page-orchestrator hook).

**Example**:
- ✅ `<MapCanvas onSave={handleSave} canSave={canSave} isSaving={isSaving} />`
- ❌ `<MapCanvas>` internally calls `courseService.saveRootMap(...)` and then `navigate(...)`.

### 6a. Page-orchestrator hook returns prop bundles

**Rule**: A page composes one top-level hook (`use<Page>` or `use<Page>Workspace`) that wires together the smaller hooks (load, save, pipeline, sidebar, etc.) and returns *grouped prop bundles* — one per major child component. The page module then becomes near-pure markup that spreads the bundles.

**When to use**: A page composes 3+ subordinate hooks, OR the page module would otherwise exceed ~120 lines. Below that threshold, consume the hooks directly in the page — adding an orchestrator buys indirection without paying for itself.

**Why**: Keeps complex page files small enough to scan as a layout. Centralizes orchestration in one testable hook. Lets each child component evolve its prop interface without rippling through the page.

**How to apply**:
- The orchestrator hook returns an object whose top-level keys mirror the major child components: `{ map, chat, modal, sidebar, … }`.
- Each bundle's shape matches that component's props exactly, so the page can do `<MapCanvas {...ws.map} />` without manual wiring.
- Cross-cutting concerns (e.g., `mobileTab`, `setMobileTab`) sit at the top level of the returned object, not inside a bundle.

**Example** (`src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts` → `src/pages/AgenticCourse/index.tsx`):
```tsx
const ws = useAgenticWorkspace({ courseId, conceptKey, routeState, navigate });
return (
  <>
    <CreateCourseModal {...ws.modal} />
    <NodeSidebar {...ws.sidebar} />
    <MapCanvas {...ws.map} />
    <ChatPanel {...ws.chat} />
  </>
);
```

`DashboardPage` and `CoursePage` deliberately *don't* use this pattern — each composes only 1–2 hooks and stays well under 150 lines, so inlining is clearer.

### 6b. Cancellation flag pattern for async effects

**Rule**: Every `useEffect` that runs an async operation must guard its setters with a `cancelled` flag closed over by the cleanup function.

**Why**: Without this, a stale fetch resolving after the dependency changes (or the component unmounts) will overwrite fresh state or call setState on an unmounted tree.

**How to apply**:
```ts
useEffect(() => {
  let cancelled = false;
  (async () => {
    try {
      const data = await service.load(id);
      if (cancelled) return;
      setState(data);
    } catch (err: any) {
      if (!cancelled) setError(err.message);
    }
  })();
  return () => { cancelled = true; };
}, [id]);
```

### 6c. Subscriptions are stored in refs and unsubscribed on cleanup

**Rule**: Service subscriptions (`observeQuery`, `onUpdate`, `onCreate` …) return `{ unsubscribe }`. Hooks store these in `useRef`s, unsubscribe before re-subscribing, and unsubscribe again in the effect cleanup.

**Why**: Re-renders or attach calls without unsubscribing first leak subscriptions and double-fire callbacks, which corrupts state.

**How to apply**: see `useAgenticPipeline.attachToSession` — it unsubscribes any prior session/message subs before creating new ones, and a final `useEffect` returns a cleanup that unsubscribes both.

---

## Component API

### 7. Prefer status unions over boolean prop explosions

**Rule**: When a component reflects a small finite state machine (loading / waiting / completed / error / etc.), accept a single union prop instead of multiple `isX` booleans.

**Why**: The "exactly one state" invariant is enforced by the type system. Adding a new state is a single change in one place.

**Example**:
- ✅ `status: 'idle' | 'running' | 'waiting_for_input' | 'completed'`
- ❌ `isLoading: boolean; isWaitingForInput: boolean; isCompleted: boolean`

### 7a. Discriminated unions when status determines which fields are valid

**Rule**: When some state fields only make sense in some statuses, model the whole state as a discriminated union keyed on `status`, not as a flat object with optional fields.

**Why**: The compiler can then narrow inside `if (state.status === 'loaded') { state.course /* typed */ }`. Optional fields force every consumer to write `if (state.thing)` checks the type system can't prove correct.

**How to apply** (`src/pages/AgenticCourse/hooks/useLoadCourse.ts`):
```ts
export type LoadCourseState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'no-composite-map'; header: CourseHeader }
  | { status: 'child-map-missing'; header: CourseHeader; compositeMapId: string; … }
  | { status: 'loaded'; course: LoadedCourse };
```

Same shape used for `ArticleState` (`{ status: 'loading' } | { status: 'ready'; article: LoadedArticle } | …`).

### 7b. Extract in-file subcomponents before splitting files

**Rule**: When a component file gets hard to scan, break it into named in-file subcomponents (not exported) before reaching for a new file. Promote a subcomponent into its own file only when it's actually reused outside the parent file.

**Why**: One-shot subcomponents aren't worth the import-graph cost of a new file, but a single block of unbroken JSX stops being scannable past ~80 lines. In-file extraction gives you the readability win without inflating the file tree.

**How to apply**: see `ChatPanel.tsx` — it's one default-exported `ChatPanel` plus internal `ChatHeader`, `ChatMessageArea`, `ChatComposer`, `AttachedFilesChips` helpers, none exported. When `MessageList` started getting reused outside `ChatPanel`, it was promoted to its own file.

---

## Module exports

### 12. Default export the file's "main" thing; named-export everything else

**Rule**:
- Page modules and the file's "main" component use `export default`.
- Hooks, services, types, primitives, in-file subcomponent helpers, and any cross-file shared utilities use **named** exports.

**Why**: Default exports make pages and component files trivially `import`-able by name (`import MapCanvas from './MapCanvas'`). Named exports make grep-by-symbol reliable for everything else.

**How to apply**:
- ✅ `export default MapCanvas` (file's headline component) + `export interface MapCanvasSaveProps { … }` alongside it.
- ✅ `export function useLoadCourse(...) { … }` (no default — hooks are always named).
- ✅ `export const courseService = new CourseService();` + `export class CourseService { … }` (singleton + class both named).
- ❌ `export default useLoadCourse` (hooks should never be default-exported).
- ❌ `export default courseService` (services should never be default-exported).

Service modules conventionally export *both* the class and a singleton instance from `<Domain>.service.ts`, then re-export both (named) from `index.ts`.

---

## Internationalization

### 8. English-only literal strings — no i18n layer

**Rule**: UI strings are written as plain English literals in JSX. No `useTranslation`, no `t('Cancel')`. The Amplify Authenticator's built-in `I18n` from `aws-amplify/utils` stays — it's a third-party UI's own system and not part of the app's translation layer.

**Why**: This project is English-only. An empty translation layer is pure ceremony — falls back to the key, adds two dependencies, and obscures the actual UI text from readers.

**If translation becomes a real need**: revisit this rule, then add `i18next` back with non-empty `resources` and convert systematically.

---

## Path aliases

### 9. One alias, `@/`, mapping to `src/`

**Rule**: Only `@/*` is configured (in both `tsconfig.json` and `vite.config.ts`). Don't add new aliases speculatively — `..` is fine for crossing 1–2 directory levels.

**Why**: One alias is easy to remember and the IDE always resolves it. Multiple aliases tend to collect orphans (the previous `@stores/*` pointed to a folder that didn't exist).

**When to add a new alias**: if a path is referenced 5+ times with `../../../` or deeper, an alias is warranted. Otherwise no.

---

## Frontend / backend boundary

### 10. Frontend code lives in `src/`, backend code in `amplify/`, types live with their consumer

**Rule**:
- Types consumed only by frontend live in `src/types/` (e.g., `amplifyDataSchema.ts` derives from the Amplify schema for frontend use).
- Types consumed by Lambdas live under `amplify/functions/_shared/types/` (e.g., `aiModels.ts`).
- Frontend code may import the Amplify-generated `Schema` type from `amplify/data/resource` — that's the legitimate schema contract surface.
- Lambda code never imports from `src/`. Frontend code never reaches into `amplify/functions/` for runtime values (types only, via the schema contract).

**Why**: Lambdas deploy independently of the frontend bundle. Cross-boundary imports break that independence and produce ugly `../../../../src/...` paths that signal the layering is wrong.

### 10a. Sharing a runtime utility across frontend and backend

**Rule**: When a utility's implementation truly must be identical on both sides (e.g., a key transform whose output is persisted), define it once under `amplify/functions/_shared/utils/<thing>.ts` and re-export it from `src/utils/<thing>.ts`. Frontend code imports from `@/utils/<thing>`; lambda code imports from `../_shared/utils/<thing>`.

**Why**: This is the only sanctioned exception to Rule 10. The single source of truth lives backend-side because backend code can't import from `src/`, but frontend code *can* reach into `amplify/functions/` for a *re-export* without inheriting the rest of the lambda module graph.

**How to apply**:
- ✅ `src/utils/nodeLabelToConceptKey.ts`:
  ```ts
  export { nodeLabelToConceptKey } from '../../amplify/functions/_shared/utils/nodeLabelToConceptKey';
  ```
- ❌ Importing the function directly from a feature file. Always go through the `src/utils/` re-export so the cross-boundary touch is in exactly one place.
- ❌ Duplicating the implementation on both sides. Drift here corrupts data (different concept keys for the same label).

Use this pattern sparingly. Most utilities don't need to be cross-boundary — only ones whose output is part of a shared contract (URL keys, hash inputs, schema-derived shapes).

---

## Data access

### 11. Use a GSI keyed query, never a `.list({ filter })` Scan

**Rule**: Every cross-row read must hit a secondary index defined in `amplify/data/resource.ts`. Use the generated `client.models.<Model>.list<Model>By<Field>[And<SortField>]({ ... })` method. If you need a new access pattern, add the GSI to the schema first.

**Why**: `client.models.X.list({ filter: ... })` without an index is a Scan. Cost and latency grow linearly with table size — small in tests, ruinous at any real scale. GSIs are O(matched rows) and predictable. We deleted `fetchAllPaginatedData` because it papered over missing GSIs and made Scans look fine.

**How to apply**:
- "Exactly one row" lookups (e.g., article by `(compositeMapId, conceptKey)`): call the keyed query and read `data[0]`.
- "All rows for a key" lookups (e.g., nodes by `mapId`): if the result might exceed one page (default 100), iterate `nextToken` inline — don't reintroduce a generic paginated helper.
- Sort-key conditions go in the second arg as `{ eq, gt, beginsWith, ... }`. Additional filters (non-key fields) go in the optional `filter` argument.
- Direct `.get({ id })` and `.list()` (no filter, no GSI) are still fine — the rule only forbids filtered Scans.

**Example**:
```ts
// ✅ Keyed query with sort condition
const { data } = await client.models.Article.listArticleByCompositeMapIdAndConceptKey({
  compositeMapId,
  conceptKey: { eq: nodeConceptKey },
});

// ✅ Single-key query with paginated consumer
const all: NodeRow[] = [];
let nextToken: string | null | undefined;
do {
  const page = await client.models.Node.listNodeByMapId({ mapId }, { nextToken });
  all.push(...(page.data ?? []));
  nextToken = page.nextToken;
} while (nextToken);

// ❌ Filtered Scan — forbidden
const articles = await client.models.Article.list({
  filter: { and: [{ compositeMapId: { eq: x } }, { conceptKey: { eq: y } }] },
});
```

### 11a. Always set `createdAt` / `updatedAt` to `new Date().toISOString()` on writes

**Rule**: When creating or updating any model row that has `createdAt`/`updatedAt` fields, populate them explicitly with `new Date().toISOString()`. Do not rely on Amplify defaults; do not partially update one without the other on a write.

**Why**: The schema declares them as `a.datetime().required()` — Amplify won't always inject them. Skipping them breaks subsequent writes. Setting both keeps `updatedAt` in sync with the actual mutation, which feeds GSIs that sort by recency.

**How to apply**:
```ts
const now = new Date().toISOString();
await client.models.Course.create({ name, …, createdAt: now, updatedAt: now });
await client.models.Course.update({ id, vectorStoreId, updatedAt: new Date().toISOString() });
```

---

## Styling

### 13. Compose Tailwind classes with `cn()`; theme through CSS variable tokens

**Rule**:
- Use `cn(...)` from `@/lib/utils` for any conditional or merged Tailwind class string.
- Theme via the design tokens defined as CSS variables (`bg-background`, `text-foreground`, `border-border`, `text-primary`, `text-destructive`, `text-muted-foreground`, `var(--radius)`, …). Do not hardcode hex colors.
- Hardcoded hex colors are only acceptable for *content-specific* visuals that aren't part of the theme (e.g., the per-level node colors in `MapFlowNode.tsx`). Add a comment when you do this.

**Why**: `cn()` correctly merges conflicting Tailwind classes (it's `twMerge(clsx(…))`). Token-based theming makes dark/light/Amplify-Authenticator overrides work uniformly without hunting hex strings.

**How to apply**:
- ✅ `cn('rounded-md px-3 py-2', isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')`
- ❌ Concatenating Tailwind classes with template literals when conditionals are involved — leads to duplicate/conflicting utilities.
- ❌ `style={{ color: '#3B82F6' }}` for theme colors — use `text-primary` (or extend the token if a new color is needed).

### 14. Wrap shadcn primitives, don't reimplement them

**Rule**: When you need a Button/Dialog/Sheet/Tabs/Textarea variant, compose with the existing primitive in `src/components/ui/` plus `className`/variant overrides. Don't fork the primitive or build a parallel implementation.

**Why**: shadcn primitives carry accessibility wiring (Radix), data-state attributes, and consistent token usage. Forks drift, lose a11y, and duplicate maintenance.

**How to apply**:
- ✅ `<Button variant="ghost" size="icon" onClick={…}><LogOut /></Button>`
- ✅ Add a new `variant` to `button.tsx`'s `variantClasses` map when a recurring style emerges.
- ❌ A new `MyCustomButton.tsx` that duplicates focus rings, disabled states, etc.

---

## Observability

### 15. Use the project's logger wrappers, not bare `console.*`

**Rule**:
- **Backend (lambdas)**: import `log` from `amplify/functions/_utils/logger`. Levels: `log.debug`, `log.info`, `log.warn`, `log.error`. `debug` is gated by `DEBUG=1`/`true`.
- **Frontend**: import the default `Logger` instance from `@/utils/client-logger` (or construct a `new Logger('myFeature')` / `logger.child('subarea')` for a scoped prefix).

**Why**: The wrappers exist so we have a single switch point if we move to structured JSON, ship to DataDog, or add a verbosity gate. Bare `console.*` calls silently bypass that.

**How to apply**:
- ✅ `log.error('[agentic-pipeline] Pipeline error:', error)`
- ✅ `logger.child('useLoadCourse').warn('subscribe failed', err)`
- ❌ `console.error('Pipeline error:', error)` in production code paths. (Throwaway dev logs are fine if removed before commit.)

Always include a bracketed scope tag at the start of the message (`[agentic-pipeline]`, `[useLoadCourse]`) so a single grep finds every call site for a feature.
