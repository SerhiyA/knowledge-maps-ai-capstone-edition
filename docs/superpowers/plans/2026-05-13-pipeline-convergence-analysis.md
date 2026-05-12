# Pipeline Convergence Analysis

> Status: analysis + implementation note. Layer A and Layer C are implemented
> on this branch; Layer B remains deferred pending real-run evidence.
>
> Trigger: the `patch_loop_logs` chat dump showed the pipeline cycling through
> Architect → Validator → Patcher → Patcher → Architect → … indefinitely, with
> the same concepts missing across every regeneration. This document explains
> why it happens and how to fix it.

## TL;DR

The pipeline cannot converge on the current code path because the validator's
**Tier 3 source-grounding feedback is silently dropped** before it reaches the
Architect or the Patcher, and the Patcher is **explicitly forbidden from adding
nodes**. So the only writer that *could* fix coverage failures isn't told what
to add, and isn't allowed to add it anyway.

Fix the feedback plumbing first (Layer A). It's the smallest change with the
biggest impact. Add iteration memory (Layer B) and a termination safety net
(Layer C) once Layer A is in.

## What's actually passed today

### Architect regeneration prompt

Files: `prompts/architectPrompt.ts`, `prompts/shared.ts:17-39`,
`agents/architect.ts:47-54`

When the validator bounces back to the Architect, the prompt contains:

- ✅ Brief, source-analysis key concepts, structural rules, JS few-shot example.
- ✅ Tier 1 failures (`STRUCTURAL ISSUES`).
- ✅ Tier 2 failed dimensions with reasoning (`QUALITY ISSUES`).
- ❌ **Tier 3 is silently dropped.** `formatRegenerationFeedback`
  (`shared.ts:17`) only formats `tier1` and `tier2`. The list of *missing
  concepts*, *contradictions*, and *ungrounded nodes* never reaches the
  Architect.
- ❌ **The previous failed map itself.** Only the revision-flow regen passes
  `previousMap` (`architectPrompt.ts:124`). Validation-failure regen does not.
  The Architect gets a textual gist of what failed and re-rolls from scratch.

### Patcher prompt

File: `prompts/patcherPrompt.ts`

- ✅ Current map JSON.
- ✅ Tier 2 failed dimensions with reasoning.
- ❌ **Tier 3 results** (missing concepts, contradictions). Dropped.
- ❌ **Source analysis** (the pool of available concepts from the uploaded
  files). Dropped.
- ❌ **Rule 2 of the prompt explicitly forbids adding nodes** ("Do NOT add or
  remove nodes unless explicitly required"). Even if Tier 3 reached it, it
  couldn't act on the missing-concepts list.

## Why the loop in `patch_loop_logs` is mechanically inevitable

Trace it through:

1. Architect emits a map without "Fault Tolerance", "Architecture Quantum",
   etc.
2. Validator Tier 3 sees the gap: *coverage 53%, missing X, Y, Z…* → escalates
   verdict to `PATCH`.
3. Patcher runs, but doesn't see the missing-concepts list and is forbidden
   from adding nodes. So it polishes labels / edges. **It cannot move
   `domainCoverage`.**
4. Validator re-runs: still `PATCH` (domainCoverage 2/3 — same concepts still
   missing).
5. After two Patcher attempts (`state.patchAttempts >= 2`), route to Architect.
6. Architect sees Tier 1 + 2 feedback, **does not see Tier 3**, **does not see
   the previous map**. Re-rolls. Likely produces a similar set with the same
   missing concepts.
7. Goto 2. The same concepts stay missing because nothing in the prompt is
   asking the model to specifically include them.

The model isn't being stubborn — the system is dropping the only feedback that
would help. Each cycle is 4–6 LLM calls. The log shows 4+ cycles already, and
LangGraph's default `recursionLimit` (25 node visits) will abort the run with
an unhelpful error before the user gets a usable map.

## Proposed fix — three layers, ordered by leverage

### Layer A — Plumb the lost feedback

Pure prompt-construction edits. No state-schema changes.

**Design constraint — don't over-force the model.** The acceptance bar is
"source-grounding coverage ≥ 60%" (the existing `coverageScore < 0.6 → PATCH`
threshold), not "include every missing concept". The model should stay
creative and pick which concepts to add based on what fits the map's
structure, audience, and pedagogical flow. Prompts must be framed as
*suggestions with a quantitative goal*, never as mandatory checklists.

1. **Extend `formatRegenerationFeedback`** to also serialise Tier 3: a
   `SOURCE GROUNDING — OPPORTUNITY` block listing missing concepts as
   *candidates* (not requirements), surfacing the current coverage % and the
   60% threshold, and explicitly leaving choice of which (and how many) to the
   model.
   Example phrasing:

   > Current source-grounding coverage: 53% (10/19 concepts from the uploaded
   > files). The acceptance threshold is 60%. To clear the threshold you only
   > need to lift coverage by 2–3 concepts — you do **not** need to add all of
   > them. Pick the ones that fit naturally into the map's structure and
   > audience level. The remaining concepts can be safely left out.
   >
   > Candidate concepts not currently in the map (from the source files):
   > Testability, Fault Tolerance / Availability, Architecture Quantum, …
   >
   > Contradictions detected (these MUST be fixed — they're factual errors,
   > not coverage gaps): …

   Contradictions stay as a "must fix" because they're correctness issues, not
   creative choices. Coverage stays as a soft suggestion.

   → `prompts/shared.ts`

2. **Pass the previous map to the Architect on validation-failure regen.**
   Already accepted as a parameter; just supply it from this code path too.
   Prompt addition framed neutrally: *"Here is what the previous attempt
   produced. Reuse the parts that work and revise where the feedback above
   suggests — including, optionally, swapping in 1–2 of the candidate
   concepts above to lift source-grounding coverage."*
   → `agents/architect.ts:47-54` and the prompt.

3. **Pass Tier 3 to the Patcher** and let it add nodes *when coverage is
   below threshold*. Add a `tier3` block to `buildPatchPrompt`. Soften
   Rule 2 conditionally:

   > Default: Do not add or remove nodes.
   > Exception: if the validator reports source-grounding coverage below 60%,
   > you MAY add 1–3 new nodes drawn from the candidate-concepts list, just
   > enough to lift coverage above the threshold. Adding more is allowed but
   > not required; pick concepts that integrate cleanly into the existing
   > tree.

   Same neutral framing — the patcher gets *permission* to add, not a
   directive to add every missing item.
   → `prompts/patcherPrompt.ts`, `agents/patcher.ts`

4. **Pass source analysis to the Patcher** so it knows the pool of concepts
   the missing ones come from (gives it the descriptions / atomic facts it
   needs to write good node labels and descriptions).
   → patcher node + prompt.

**Intuition:** Layer A alone is likely enough to break the loop in the
captured log, because the patcher will finally see the missing list, will be
permitted to add 1–3 nodes to clear 60%, and the architect's regenerations
will know which previous topology failed. None of this forces the model
toward a specific shape — it just removes the dead-end the current prompts
create.

**Failure-mode to watch for:** if the LLM interprets "candidate concepts" as
a checklist and starts dumping all 9 missing concepts into the map (degrading
quality), tighten the language ("add at most 3") and/or add an example of
the desired behaviour in the prompt. We'll know from the next real run.

### Layer B — Iteration memory in state

Durable context across cycles instead of one-shot feedback.

5. **Add `attemptHistory`** to `PipelineState`, shape roughly:

   ```ts
   Array<{
     attempt: number;
     verdict: ValidationResult['verdict'];
     failedDims: string[];
     tier3Summary: string;
     nodeLabels: string[];
   }>
   ```

   Append in the validator on each pass.
6. **Architect prompt gets the last 1–2 entries:** "your previous attempts
   produced these node sets and failed for these reasons; produce something
   materially different that covers what was missing."
7. **Independent `architectAttempts` counter** (not reset by Patcher) so we can
   reason about global progress.

Without Layer A this is wasted context. With Layer A it prevents oscillation
between two failing topologies.

### Layer C — Termination safety net

Small, decoupled, can ship anytime.

8. **After `architectAttempts >= N` (e.g. 2) with latest verdict `PATCH`,
   accept the current map and `END`.** The user gets the best-yet patched map.
   `REJECT_STRUCTURAL` / `REJECT_QUALITY` after the cap surfaces an actual
   error rather than spinning to LangGraph's recursionLimit.
   → `graph/pipeline.ts` `routeAfterValidator`.

This isn't the fix; it's a backstop. Put it in early because it's tiny and
protects against future regressions too.

## A separate question worth answering

The Tier 3 threshold `coverageScore < 0.6` (`agents/validator.ts:75`) is a
magic number called out in `WEAKNESSES_TO_POLISH.md`. Once Layer A lands, we
should look at the actual distribution of coverage scores on real runs and
decide whether 60% is the right line, or whether `PATCH` at e.g. 65% should be
acceptable as a final result — i.e., should `PATCH` itself be a terminal
verdict after one successful cycle? Worth a small conversation after we see
Layer A's effect.

## Suggested implementation order

1. **Layer A** as a single PR-sized change touching ~3 files. Implemented on
   this branch with prompt-builder coverage.
2. Run a real session against the same source PDFs that produced
   `patch_loop_logs`. Expectation: the loop terminates in 1–2 cycles instead
   of 5+.
3. **Layer C** next — tiny, independent, protects future runs. Implemented on
   this branch with an architect-attempt cap.
4. **Layer B** later if real traces still show topological oscillation.

## Files touched (Layer A)

- `amplify/functions/agentic-pipeline/prompts/shared.ts`
- `amplify/functions/agentic-pipeline/prompts/architectPrompt.ts`
- `amplify/functions/agentic-pipeline/prompts/patcherPrompt.ts`
- `amplify/functions/agentic-pipeline/agents/architect.ts`
- `amplify/functions/agentic-pipeline/agents/patcher.ts`
- Tests: `prompts/__tests__/promptBuilders.test.ts` (extend existing)

## Follow-up questions

- ~~Should the Patcher's relaxed "may add nodes" rule be gated on a specific
  failure dimension?~~ **Resolved:** gate it on Tier 3
  `coverageScore < 0.6` (the same threshold the validator uses). That matches
  the user's intent — only loosen the rule when source-grounding coverage is
  actually below the acceptance bar.
- For Layer B's `attemptHistory`, do we cap it at the last N entries or keep
  full history? My instinct: cap at 3 — that's enough for "don't repeat" while
  keeping the prompt token budget under control.
- Should the architect-attempts cap (Layer C) be an env var or hard-coded? My
  instinct: hard-coded constant first (named, not magic), env var if/when we
  see a need to tune in prod.
