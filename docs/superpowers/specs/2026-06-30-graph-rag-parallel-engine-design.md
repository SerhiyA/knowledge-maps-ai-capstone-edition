# Graph RAG Parallel Engine — Design

**Date:** 2026-06-30
**Status:** Approved design, pending implementation plan
**Author:** Serhii Artymovych (with Claude)

## 1. Goal

Add a second, parallel retrieval engine — **Graph RAG** (a true knowledge
graph) — alongside the existing managed-vector-store RAG, selectable per course
via a UI toggle on the course-creation form. When the toggle is on, the agentic
pipeline grounds **both** concept-map generation and article generation in the
knowledge graph instead of the OpenAI vector store.

The purpose is **comparative evaluation**: run cohorts at `ragMode=GRAPH` and
compare them against the existing `ragMode=VECTOR` cohorts inside the current
pipeline-metrics study, with no structural change to the evaluation framework.

### Non-goals

- Replacing the vector-store engine. Both engines coexist permanently.
- Faithful Microsoft-GraphRAG community detection / global search. Out of scope
  for v1; the storage choice leaves a path to it later (see §9).
- Predefining a global entity/relationship schema. Explicitly rejected — docs
  are open-domain (see §4).

## 2. Architecture: one new implementation behind the existing seam

The feature hangs entirely off the existing `IVectorStoreService` interface
(`amplify/functions/_services/vectorStore/types.ts`). We add a second
implementation and select it by mode. No consumer changes shape.

```
                   ragMode: 'VECTOR' | 'GRAPH'   (per-course, set at creation)
                              │
resolveVectorStore() ── getVectorStoreService(ragMode) ──┬─ OpenAiVectorStoreService   (today)
                                                         └─ GraphRagVectorStoreService  (new)
                              │
        both implement: createStore() + query() → { output, citations }
                              │
    consumed unchanged by: sourceAnalystNode  &  generateAgenticArticle
```

`getVectorStoreService()` becomes `getVectorStoreService(mode: RagMode)`,
memoized per mode. This is the only change to the wiring; both retrieval
consumers keep calling the same interface and the same
`{ output, citations }` contract.

### Components and their responsibilities

| Unit | Responsibility | Depends on |
|------|----------------|------------|
| `GraphRagVectorStoreService` | Implements `IVectorStoreService` over a knowledge graph | Neo4j driver, LangChain `LLMGraphTransformer`, an embedding model |
| `getVectorStoreService(mode)` | Engine selection (factory) | both service implementations |
| Neo4j client wrapper | Connection lifecycle, `graphId`-scoped Cypher | Amplify secrets (URI/user/password) |
| Toggle plumbing | Carry `ragMode` from form → mutation → state → engine selection | data model, pipeline state |

## 3. The Graph RAG engine (`GraphRagVectorStoreService`)

Implements the same two methods as the vector engine.

### `createStore({ name, fileUrls })` — ingestion

1. Fetch + chunk the PDFs, reusing the existing presign/fetch path used by the
   vector engine.
2. **Pure open extraction:** run LangChain `LLMGraphTransformer` over the chunks
   with **no** `allowedNodes` / `allowedRelationships` — the LLM induces entity
   and relationship types freely per chunk (see §4).
3. **Name normalization:** canonicalize entity names (case/whitespace) to reduce
   duplicate nodes. (Embedding-based duplicate merging and per-course schema
   induction are deferred — see §4.)
4. Write to Neo4j via `addGraphDocuments(docs, { includeSource: true })`.
   `includeSource: true` is load-bearing: it creates source `Document` (chunk)
   nodes linked to entities via `MENTIONS`, carrying the original chunk `text`
   and `fileName` / `page` metadata. This is how citations are recovered at
   query time.
5. Tag every node and relationship with a `graphId` property for multi-tenant
   isolation within a single Aura database. Return that `graphId` as the opaque
   store handle.
6. **Populate the entry-point index:** compute embeddings for entity nodes
   (name + any extracted description) and store them in a Neo4j native vector
   index, scoped/filtered by `graphId`. This index backs the semantic entry hop
   in `query` (§3, step 1). Required even in v1 — open extraction still needs a
   way in.

### `query({ storeId, prompt, model, schema, maxOutputTokens })` — local search

1. **Entry point:** seed entities via a Neo4j native vector index over node
   text (semantic entry). NOTE: this entry hop uses embeddings — this is
   standard GraphRAG "local search," not a contradiction of the graph approach.
2. **Expand:** Cypher k-hop traversal (default 1–2 hops, tunable) from the seed
   entities to gather a connected subgraph plus the linked source `Document`
   chunks.
3. **Compose:** build the LLM context from subgraph relationship facts + source
   excerpts, then call the model. When a Zod `schema` is supplied (as
   `sourceAnalyst` does), use structured output, matching the existing call
   shape.
4. **Return** `{ output, citations }`.

### `deleteStore(graphId)`

`MATCH (n { graphId }) DETACH DELETE n`, best-effort (errors swallowed, matching
the existing interface contract).

## 4. Open-domain extraction (no predefined schema)

Because every course is a different domain, entity/relationship types **cannot**
be predefined. `LLMGraphTransformer` supports this directly: with empty
`allowedNodes` / `allowedRelationships`, extraction is unconstrained and the LLM
infers types per document.

**v1 decision: pure open extraction + name normalization only.** Start simple,
observe graph quality against the Tier-3 grounding metrics, then decide whether
more is needed.

**Known trade-off (to monitor):** fully-open extraction can fragment the graph —
the same entity type labeled inconsistently (`Person`/`Author`/`Researcher`) or
the same entity named inconsistently (`Einstein`/`A. Einstein`) becomes
disconnected nodes, weakening k-hop traversal and therefore Tier-3 grounding.

**Deferred mitigation (revisit if metrics show fragmentation):** per-course
**dynamic schema induction** — a cheap LLM pass over sampled chunks induces the
entity/relationship types *that course's docs actually contain*, then extraction
runs constrained to that induced schema. This gives intra-course consistency
with zero hardcoding and stays fully domain-agnostic across courses. Plus
optional embedding-similarity entity merging. Not built in v1; added only if the
data justifies it.

## 5. Citation fidelity (what makes the comparison fair)

The evaluation framework (`SourceCitation` → Tier-3 grounding + the
`[METRICS-REPORT]` citation funnel) expects `fileName` / `quote` / `score`. The
graph engine produces them from the traversed source chunks:

- `fileName` / `pageNumber` ← the source `Document` node's metadata.
- `quote` ← chunk text capped at 400 chars (as today); `fullText` ← untruncated,
  for the score-threshold and LLM-judge quality gates.
- `score` ← the vector-entry similarity, optionally decayed by hop distance,
  **normalized to [0, 1]** per the adapter contract already documented in
  `types.ts` (the score-threshold filter compares against [0, 1] and would
  silently misfire otherwise).

Both engines therefore emit identical citation shapes and flow through the same
score pre-filter → LLM-judge → funnel. The engines differ only in *how* chunks
were selected (managed vector search vs. KG traversal) — precisely the variable
under study.

## 6. Toggle plumbing (follows the path `assetPaths` already takes)

- **Form:** a checkbox in `src/pages/AgenticCourse/components/CreateCourseModal.tsx`
  ("Use Graph RAG (experimental)"), `useState(false)`, threaded through
  `CourseBriefData` → `useCourseCreation` → `startNewCourse`.
- **Mutation:** new `ragMode` argument on `startAgenticPipeline`
  (`amplify/data/resource.ts`, the mutation args block).
- **Data model:** `ragMode: a.enum(['VECTOR', 'GRAPH'])` on `Course`, carried
  onto `AgenticSession`. The existing `vectorStoreId` field holds the opaque
  handle for *either* engine (an OpenAI vector-store id or a `graphId`) —
  documented, no rename churn. Child-map sessions reuse the parent course's
  `ragMode` + handle exactly as `vectorStoreId` is reused today
  (`lookupCourseVectorStore`).
- **Pipeline state:** `ragMode` added to `PipelineState`; `handler.ts` seeds it
  from the mutation arg; `resolveVectorStore` and both retrieval consumers select
  the engine from it.

Default `ragMode` is `VECTOR` (existing behavior unchanged when the toggle is
off or absent).

## 7. Lifecycle & multi-tenancy

One Neo4j Aura instance. Every course's subgraph is isolated by `graphId`
property. Connection URI + credentials supplied via Amplify secrets; Aura over
`neo4j+s://` needs no VPC. Cleanup deletes by `graphId` (§3).

## 8. Evaluation integration

The evaluation harness is structurally unchanged (Tier-1 structural, Tier-2
pedagogical, Tier-3 grounding, citation funnel, per-agent timing). We add
`ragMode` to the `[METRICS-REPORT]` JSON so each run is labeled by engine. A
cohort becomes "15 courses at `ragMode=GRAPH`," compared against existing
`ragMode=VECTOR` cohorts.

## 9. Risks / open questions

- **`LLMGraphTransformer` is experimental in LangChain JS.** If extraction
  quality or API stability proves shaky, the fallback is hand-rolled Zod
  structured-output extraction (the codebase already leans on Zod) feeding the
  same Neo4j store. Storage + retrieval design is unchanged by that swap.
- **Ingestion latency/cost.** KG extraction is many LLM calls over chunks —
  slower and pricier than the managed vector upload. It will surface in
  per-agent timing (a legitimate, measurable axis of the comparison), but should
  be understood before launching a 15-course cohort.
- **Graph fragmentation under pure-open extraction** (§4) — monitored via
  Tier-3; mitigation deferred until metrics justify it.
- **Aura free-tier limits** (node count, single database) — adequate for
  cohorts; flagged for scale.

## 10. Testing (test-first)

Tests precede implementation, per the standing TDD workflow.

- `GraphRagVectorStoreService` adapter against a **mocked Neo4j driver**:
  extraction call shape, `graphId` tagging, traversal query construction, and
  especially **citation mapping** (source-node metadata → `SourceCitation`,
  score normalization to [0, 1]).
- Engine-selection factory: `getVectorStoreService('GRAPH' | 'VECTOR')`.
- `ragMode` threading: mutation arg → pipeline state → consumer engine selection
  (unit-level, no live Neo4j).
- A thin integration smoke test gated on a real Aura test instance (opt-in, not
  in the default unit run).
