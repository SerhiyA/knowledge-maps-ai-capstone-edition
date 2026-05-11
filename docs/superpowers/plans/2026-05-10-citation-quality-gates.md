# Citation Quality Gates — Implementation Plan

> Subagent-driven execution. TDD per task. No commits between tasks.

**Goal:** Stop noisy chunks (TOC entries, vocabulary pages, navigation text) from leaking into article generation.

**Architecture:** Three-stage filter, layered cheapest-first. Stop discarding the OpenAI relevance score; add an LLM-as-judge stage for semantic noise; preserve the existing post-write reference filter.

**Stages:**
1. **Score pre-filter** (free, deterministic): drop chunks below `CITATION_SCORE_THRESHOLD` (default 0.4).
2. **LLM judge** (one cheap call, batched): semantic relevance per citation against the article topic.
3. **Post-write filter** (already exists): drop citations the article LLM didn't actually reference.

**Internal-only data shape:** add `score` and `fullText` to `SourceCitation` so the judge sees unabbreviated text. Strip `fullText` before persistence — the public/persisted shape stays `{ fileName, pageNumber?, quote }`.

---

## Tasks

### P5-T1 — Score capture + score-based pre-filter

**Why first:** Just stop ignoring the score field. Free win, deterministic, foundation for the judge to operate on a smaller set.

**Files:**
- Modify: `amplify/functions/_services/vectorStore/types.ts` (add optional `score` and `fullText` to `SourceCitation`)
- Modify: `amplify/functions/_services/vectorStore/implementations/OpenAiVectorStoreService.ts` (capture score + full text in `extractCitations`)
- Modify: `amplify/functions/_shared/utils/generateAgenticArticle.ts` (`searchSources` filters by score; logs dropped count)

**Behavior:**
- `extractCitations` reads `result.score` (number 0–1, may be undefined for older API shapes) and the full `result.text` (no truncation for `fullText`; `quote` stays at 400 chars truncated for storage/display).
- `searchSources` reads `process.env.CITATION_SCORE_THRESHOLD` (default `'0.4'`, parsed as float). Citations with `score < threshold` are dropped. Citations with undefined score pass through (defensive — never silently drop what we can't rank).
- Log a single line per article: `[citation-filter] score-stage: kept=N dropped=M (threshold=T)`.

**Tests:** add tests in `amplify/functions/_services/vectorStore/__tests__/OpenAiVectorStoreService.test.ts` (create dir if needed) covering:
- Score is captured when present in `file_search_call.results`.
- Score is undefined when absent.
- `fullText` carries the untruncated content; `quote` is the truncated 400-char version.
- Existing dedup behavior preserved.

### P5-T2 — LLM judge util

**Why:** Catches the semantic noise score-filter can't (TOC entries that score well lexically).

**Files:**
- Create: `amplify/functions/_shared/utils/filterCitationsByRelevance.ts`
- Create: `amplify/functions/_shared/utils/__tests__/filterCitationsByRelevance.test.ts`

**Behavior:**
- Pure function `filterCitationsByRelevance(citations, { topic, description }, opts?: { aiService?: IAiApiService })`.
- DI-style — optional `aiService` arg with default factory using `SupportedAiModels.GEMINI_3_1_FLASH_LITE` (cheapest tier).
- Single batched LLM call: prompt lists all citations numbered, asks the model to return a JSON object with `keep: number[]` (1-indexed) and a one-line `reason`.
- Uses Zod schema for output validation.
- Fail-open: on parse error or LLM error, return all citations unchanged (better to keep noise than drop real content).
- Reads from `fullText` if present, else `quote` (works either way).

**Tests:** unit tests with injected fake `IAiApiService` covering:
- LLM returns valid `keep` set → those citations kept, others dropped.
- LLM returns malformed JSON → fail-open (all kept).
- LLM throws → fail-open.
- Empty citation list → no LLM call, returns empty.

### P5-T3 — Wire judge into searchSources + observability

**Why:** Activate the judge in the article generation flow. Plus structured logging so the user can monitor what's getting filtered.

**Files:**
- Modify: `amplify/functions/_shared/utils/generateAgenticArticle.ts` (`searchSources` calls judge after score filter; strip `fullText`/`score` before passing onward)

**Behavior:**
- After score filter, call `filterCitationsByRelevance` with the surviving citations + node label/description.
- Log `[citation-filter] judge-stage: kept=N dropped=M`.
- Strip internal-only fields (`score`, `fullText`) before returning to the caller — `composeArticle` and `persistArticle` continue to see the existing `{ fileName, pageNumber?, quote }` shape.

**Tests:** none new (this task is pure wiring; the components are tested in T1 and T2). Verified by full suite green + manual smoke.

### P5-T4 — Convention compliance check

**Final step:** verify all new code follows the project's Core Principles, Architecture, and Project Organization rules. Documented inline in the SUMMARY at the bottom of this file.

---

## SUMMARY

**Status: Phase 5 complete.** All 4 tasks executed, 122 tests across 21 files green, build clean, type-check clean.

### What shipped

The article-generation pipeline now runs a three-stage citation filter:

```
file_search → dedup vs existing → score filter → LLM judge → strip internal fields → article writer
                                       ↓               ↓
                                  (deterministic) (one cheap LLM call, fail-open)
```

**New behavior:**
- `OpenAiVectorStoreService.extractCitations` now captures the `score` field (was discarded) and the unabbreviated `fullText` (in addition to the existing 400-char `quote`).
- `searchSources` in `generateAgenticArticle.ts` filters out citations with score below `CITATION_SCORE_THRESHOLD` (env, default `0.4`), then runs them through `filterCitationsByRelevance` which asks Gemini Flash Lite to drop semantic noise (TOC entries, vocabulary pages, navigation chunks). Both stages log structured one-liners for observability.
- Internal-only fields (`score`, `fullText`) are stripped before the citations leave `searchSources`. The composer, the persistence layer, and the existing `filterReferencedCitations` post-write step continue to see the existing `{ fileName, pageNumber?, quote }` shape — zero downstream contract changes.

### Files

**Modified:**
- `amplify/functions/_services/vectorStore/types.ts` — added optional `score` and `fullText` to `SourceCitation`, with adapter-contract docs requiring score normalization to [0, 1].
- `amplify/functions/_services/vectorStore/implementations/OpenAiVectorStoreService.ts` — `extractCitations` captures the new fields; exported for testing.
- `amplify/functions/_shared/utils/generateAgenticArticle.ts` — `searchSources` runs the three-stage filter; structured logging per stage; strips internal fields on the way out.

**Created:**
- `amplify/functions/_services/vectorStore/__tests__/OpenAiVectorStoreService.test.ts` — 6 tests for `extractCitations`.
- `amplify/functions/_shared/utils/filterCitationsByRelevance.ts` — pure DI-style judge util; one batched LLM call; Zod-validated; fail-open on every error path.
- `amplify/functions/_shared/utils/__tests__/filterCitationsByRelevance.test.ts` — 8 tests.

### Test count delta

108 → 122 tests (+14). 19 → 21 test files (+2).

### Convention compliance review

Opus reviewed against the user's stated principles. Verdict: **compliant**. Findings:

| Area | Verdict | Notable findings |
|---|---|---|
| Core Principles | Compliant | One minor: `JudgeContext` interface is single-use (could be inlined args). Cosmetic. |
| Test-First | Compliant | Tests are behavior-focused with proper DI seams. |
| Architecture (layered) | Compliant | One worthwhile fix applied: documented score-normalization contract on `SourceCitation.score` (prevents future adapter from silently misfiring the threshold). One pragmatic deviation acknowledged: `score`/`fullText` live on the public type but are stripped before persistence. Trade-off documented in JSDoc. |
| Project Organization | Compliant | Tests in `__tests__/` siblings per Phase 1 cleanup; logging style matches existing `[component] message` pattern. |

### Deferred follow-ups (none blocking)

Ranked by impact, all optional:

1. **Consider an internal `ScoredCitation` type** to split the public service contract from the in-pipeline shape so `fullText`/`score` don't live on `SourceCitation`. Worth doing if/when a third filter stage gets added.
2. **Drop `JudgeContext` interface** — inline `topic`/`description` as plain args. Pure cosmetics.
3. **One integration test for `searchSources`** — verify dedup → score filter → judge wiring end-to-end. Optional; current unit coverage is already strong.

### How to test in the browser

1. **Sandbox redeploy required** — the article-generation Lambda code changed (no schema change). Restart `npx ampx sandbox --stream-function-logs`.
2. **Generate an article on a node that previously surfaced TOC/vocab citations.** Watch the sandbox log stream for two new lines per article generation:
   - `[citation-filter] score-stage: kept=N dropped=M (threshold=0.4)`
   - `[citation-filter] judge-stage: kept=N dropped=M`
3. **Tune the threshold** by setting `CITATION_SCORE_THRESHOLD` in the agentic-pipeline env (or via `ampx sandbox secret set`). Start at 0.4; tighten to 0.5 or 0.6 if the score stage is letting too much through.

### Working-tree snapshot at end of session

7 uncommitted entries:
- 3 modified Lambda source files
- 4 new (the two test files + the new util + the plan doc itself)

No commits made (per the user's "review before commit" rule).

### What was NOT done in this phase

- No changes to the article-write prompt (the writer still sees the existing 400-char snippets + the search-LLM's `excerpts`). The user's earlier question about "should we add full citations to the article writer?" was discussed but not acted on — the recommendation was to keep `excerpts` as the primary source of writing material since the researcher-as-filter benefit is real, especially now that citations get judged for noise.
- No changes to the persisted `Article.sourceCitationsJson` shape. The judge runs against richer context internally but the stored citation row format is unchanged — frontend renders citations the same way.
- No retry / reprocess logic for previously-generated articles. Old articles keep their old citation sets; only new (or refined) articles get the quality gate. Acceptable per "ship the quality gate, observe, iterate".

