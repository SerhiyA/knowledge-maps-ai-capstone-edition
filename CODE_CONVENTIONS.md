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

---

## Component API

### 7. Prefer status unions over boolean prop explosions

**Rule**: When a component reflects a small finite state machine (loading / waiting / completed / error / etc.), accept a single union prop instead of multiple `isX` booleans.

**Why**: The "exactly one state" invariant is enforced by the type system. Adding a new state is a single change in one place.

**Example**:
- ✅ `status: 'idle' | 'running' | 'waiting_for_input' | 'completed'`
- ❌ `isLoading: boolean; isWaitingForInput: boolean; isCompleted: boolean`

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
