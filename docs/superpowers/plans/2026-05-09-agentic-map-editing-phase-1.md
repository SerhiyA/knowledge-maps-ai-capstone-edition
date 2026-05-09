# Agentic Map Editing — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Story A from the spec — user can revise a generated-but-unsaved map via chat, with the planner deciding patch vs regenerate, validators skipped on patches, and an instruction-compliance check at the end.

**Architecture:** New `reviseAgenticMap` mutation adds a third verb to the pipeline alongside start/continue. A revision sub-graph branches on the planner's strategy: focused-patch path (`userEditPatcher → instructionCompliance`) or full-regen path (`architect → validator → patcher loop → instructionCompliance`). New agents take their AI service via constructor injection so unit tests don't need module mocks. Frontend gains one new service method, one new hook action, and one routing branch in `handleSendMessage`.

**Tech Stack:** TypeScript everywhere · Vitest for tests · LangGraph for the pipeline · AWS Amplify Gen 2 for AppSync mutations & Lambda · React 19 + custom hooks.

**Source spec:** `AGENTIC_MAP_EDITING_SPEC.md` (sections 4 and 6 cover this phase).

**Critical rules from project memory:**
- Test-first. Write the failing test, see it fail, then implement.
- New code uses dependency injection for AI services (see Task 3 for the pattern).
- Do NOT auto-commit between tasks. Each task ends with verification and a hand-back to the user for review.

---

## File Structure

### Backend (`amplify/`)

| File | Action | Purpose |
|---|---|---|
| `amplify/data/resource.ts` | modify | Add `reviseAgenticMap` mutation declaration. |
| `amplify/functions/agentic-pipeline/graph/state.ts` | modify | Add `userRevisionInstruction`, `previousMap`, `revisionStrategy`, `instructionCompliance` annotations. Export `RevisionStrategy` and `InstructionComplianceResult` types. |
| `amplify/functions/agentic-pipeline/agents/revisionPlanner.ts` | create | New agent: classify patch vs regenerate. |
| `amplify/functions/agentic-pipeline/agents/revisionPlanner.test.ts` | create | Unit tests for the agent (with injected mock AI service). |
| `amplify/functions/agentic-pipeline/prompts/revisionPlannerPrompt.ts` | create | Prompt builder. |
| `amplify/functions/agentic-pipeline/agents/userEditPatcher.ts` | create | New agent: applies user edit instruction to current map. |
| `amplify/functions/agentic-pipeline/agents/userEditPatcher.test.ts` | create | Unit tests. |
| `amplify/functions/agentic-pipeline/prompts/userEditPatcherPrompt.ts` | create | Prompt builder. |
| `amplify/functions/agentic-pipeline/prompts/architectPrompt.ts` | modify | Accept optional `previousMap` + `userRevisionInstruction`. |
| `amplify/functions/agentic-pipeline/prompts/promptBuilders.test.ts` | modify | Add tests for the new architect-with-revision-context branch. |
| `amplify/functions/agentic-pipeline/agents/instructionCompliance.ts` | create | New agent: confirms revised map addresses the instruction. |
| `amplify/functions/agentic-pipeline/agents/instructionCompliance.test.ts` | create | Unit tests. |
| `amplify/functions/agentic-pipeline/prompts/instructionCompliancePrompt.ts` | create | Prompt builder. |
| `amplify/functions/agentic-pipeline/utils/loadCurrentMap.ts` | create | Loads `GeneratedMap` from `AgenticSession.resultMapJson`. |
| `amplify/functions/agentic-pipeline/utils/loadCurrentMap.test.ts` | create | Unit tests. |
| `amplify/functions/agentic-pipeline/graph/revisionPipeline.ts` | create | Compiled revision sub-graph. |
| `amplify/functions/agentic-pipeline/graph/revisionPipeline.test.ts` | create | Unit tests for the routing functions. |
| `amplify/functions/agentic-pipeline/handler.ts` | modify | Add `handleRevise` discriminator. |

### Frontend (`src/`)

| File | Action | Purpose |
|---|---|---|
| `src/services/agenticPipeline/types.ts` | modify | Add `ReviseMapInput` and `RevisionStrategy` types. |
| `src/services/agenticPipeline/AgenticPipeline.service.ts` | modify | Add `reviseMap()` method. |
| `src/services/agenticPipeline/AgenticPipeline.service.test.ts` | create | First service test in the project. Verifies `reviseMap` calls the right mutation with the right args. |
| `src/pages/AgenticCourse/hooks/useAgenticPipeline.ts` | modify | Add `reviseMap` action. |
| `src/pages/AgenticCourse/hooks/useAgenticPipeline.test.ts` | create | Hook unit tests for `reviseMap`. |
| `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts` | modify | Update `handleSendMessage` routing to call `reviseMap` when `status === 'completed' && resultMapJson`. |
| `src/pages/AgenticCourse/hooks/useAgenticWorkspace.test.ts` | create | Hook test for the new routing branch. |

### Test infrastructure

| File | Action | Purpose |
|---|---|---|
| `vitest.config.ts` | create | Configure jsdom env for `src/**/*.test.ts(x)` and node env for `amplify/**/*.test.ts`. |
| `vitest.setup.ts` | create | `@testing-library/jest-dom` global matchers. |
| `package.json` | modify | Add `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` devDeps. |

---

## Task 0: Set up React testing infrastructure

**Why first:** Tasks 10–12 need to test React hooks. Vitest works for backend tests today (no env needed), but hooks require jsdom + `@testing-library/react`. Set this up once so subsequent tasks can write tests without yak-shaving.

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`
- Create: `vitest.setup.ts`
- Create: `src/test/sanity.test.ts`

- [ ] **Step 1: Install testing libraries**

```bash
yarn add -D @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom
```

- [ ] **Step 2: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    setupFiles: ['./vitest.setup.ts'],
    // Per-file environment via comment pragma (// @vitest-environment jsdom).
    // Default to node so backend tests stay fast; opt into jsdom in src/ test files.
    environment: 'node',
  },
});
```

- [ ] **Step 3: Create `vitest.setup.ts`**

```ts
import '@testing-library/jest-dom/vitest';
```

- [ ] **Step 4: Add a sanity test that proves jsdom + RTL load**

Create `src/test/sanity.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { createElement } from 'react';

describe('test infra', () => {
  it('renders a React element under jsdom', () => {
    const { container } = render(createElement('div', null, 'hello'));
    expect(container.textContent).toBe('hello');
  });
});
```

- [ ] **Step 5: Run the sanity test to verify infra**

```bash
yarn test src/test/sanity.test.ts --run
```

Expected: 1 test passed.

- [ ] **Step 6: Run the existing prompt-builder tests to verify backend tests still work**

```bash
yarn test amplify/functions/agentic-pipeline/prompts/promptBuilders.test.ts --run
```

Expected: existing tests still pass.

- [ ] **Step 7: Hand back for review.** Report which deps were added and confirm both test suites green.

---

## Task 1: Extend `PipelineState` with revision fields

**Why now:** Every later backend task references these state fields. Define the contract first.

**Files:**
- Modify: `amplify/functions/agentic-pipeline/graph/state.ts`

- [ ] **Step 1: Add new types and annotations**

In `state.ts`, after the existing exports, add:

```ts
export type RevisionStrategy = 'patch' | 'regenerate';

export interface RevisionPlan {
  strategy: RevisionStrategy;
  sourceAnalysisNeeded: boolean;
  reason: string;
}

export interface InstructionComplianceResult {
  followed: boolean;
  addressed: string[];
  missing: string[];
  notes: string;
}
```

In the `Annotation.Root({ ... })` block, add these fields (alphabetised with the existing siblings):

```ts
  // Revision flow inputs/outputs
  userRevisionInstruction: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  previousMap: Annotation<GeneratedMap | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  revisionPlan: Annotation<RevisionPlan | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  instructionCompliance: Annotation<InstructionComplianceResult | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

Expected: no errors.

- [ ] **Step 3: Hand back for review.** No tests for type-only changes — type-check is the verification.

---

## Task 2: Add `reviseAgenticMap` mutation to the data schema

**Why now:** Independent declaration; everything downstream can reference it.

**Files:**
- Modify: `amplify/data/resource.ts`

- [ ] **Step 1: Add the mutation declaration**

After the `continueAgenticPipeline` block (around line 184), add:

```ts
    reviseAgenticMap: a
      .mutation()
      .arguments({
        sessionId: a.string().required(),
        courseId: a.string().required(),
        instruction: a.string().required(),
        // Phase 1 is transient-only — no source discriminator yet.
        parentConceptKey: a.string(),
        compositeMapId: a.string(),
      })
      .returns(a.json())
      .authorization((allow) => [allow.authenticated()])
      .handler(a.handler.function(agenticPipeline).async()),
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

Expected: no errors.

- [ ] **Step 3: Hand back for review.** Note: this is a schema change. Sandbox needs to redeploy to pick it up; the user will do that when reviewing.

---

## Task 3: Build `revisionPlanner` agent (with DI)

**Why this shape:** New agents accept the AI service as a constructor arg with a default factory. Tests inject a fake; production code uses the default. This is the DI pattern that satisfies the project's "depend on interfaces, not SDKs" rule without rewriting existing agents.

**Files:**
- Create: `amplify/functions/agentic-pipeline/prompts/revisionPlannerPrompt.ts`
- Create: `amplify/functions/agentic-pipeline/agents/revisionPlanner.ts`
- Create: `amplify/functions/agentic-pipeline/agents/revisionPlanner.test.ts`

- [ ] **Step 1: Write the prompt builder**

Create `prompts/revisionPlannerPrompt.ts`:

```ts
import type { GeneratedMap } from '../graph/state';

interface BuildArgs {
  currentMap: GeneratedMap;
  instruction: string;
  hasVectorStore: boolean;
  isChildMap: boolean;
}

export function buildRevisionPlannerPrompt({ currentMap, instruction, hasVectorStore, isChildMap }: BuildArgs): string {
  const summary = `${currentMap.nodes.length} nodes, ${currentMap.edges.length} edges`;
  const labels = currentMap.nodes.map((n) => n.label).join(', ');
  return `You are the Revision Planner for a concept map editor.

Decide whether the user's instruction calls for a SURGICAL PATCH (a few targeted edits) or a FULL REGENERATION (broad restructuring).

Current map: ${summary}.
Map type: ${isChildMap ? 'child map' : 'root map'}.
Source material available: ${hasVectorStore ? 'yes' : 'no'}.

Node labels: ${labels}

User instruction:
${instruction}

Choose 'patch' for: renames, label tweaks, edge wording, description rewrites, adding/removing/replacing a small number of nodes (≤3), local branch cleanup, tone changes.
Choose 'regenerate' for: changing the root topic, replacing multiple branches, asking for a different organising principle, audience change, source-driven restructuring.

Set sourceAnalysisNeeded=true ONLY if you choose 'regenerate' AND the instruction needs grounding in source material (e.g., 'add what the textbook says about X').

Respond with ONLY valid JSON in this shape:
{ "strategy": "patch" | "regenerate", "sourceAnalysisNeeded": boolean, "reason": "one short sentence" }
`;
}
```

- [ ] **Step 2: Write the failing agent test (DI-style)**

Create `agents/revisionPlanner.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { runRevisionPlanner } from './revisionPlanner';
import type { GeneratedMap } from '../graph/state';

const map: GeneratedMap = {
  nodes: [
    { id: 1, label: 'Root', description: 'r' },
    { id: 2, label: 'Child', description: 'c' },
  ],
  edges: [{ from: 1, to: 2, label: 'has' }],
};

function fakeAi(response: unknown) {
  return {
    sendPrompt: vi.fn(async () => response),
    generateGraph: vi.fn(),
    generateArticle: vi.fn(),
  };
}

describe('runRevisionPlanner', () => {
  it('returns the LLM plan when valid', async () => {
    const ai = fakeAi({ strategy: 'patch', sourceAnalysisNeeded: false, reason: 'rename only' });
    const plan = await runRevisionPlanner({
      currentMap: map,
      instruction: 'rename Child to Subroot',
      hasVectorStore: false,
      isChildMap: false,
    }, { aiService: ai });
    expect(plan).toEqual({ strategy: 'patch', sourceAnalysisNeeded: false, reason: 'rename only' });
    expect(ai.sendPrompt).toHaveBeenCalledTimes(1);
  });

  it('falls back to regenerate when LLM output is malformed', async () => {
    const ai = fakeAi({ wrong: 'shape' });
    const plan = await runRevisionPlanner({
      currentMap: map,
      instruction: 'something',
      hasVectorStore: false,
      isChildMap: false,
    }, { aiService: ai });
    expect(plan.strategy).toBe('regenerate');
    expect(plan.reason).toMatch(/fallback|invalid/i);
  });
});
```

- [ ] **Step 3: Run the test to confirm it fails**

```bash
yarn test amplify/functions/agentic-pipeline/agents/revisionPlanner.test.ts --run
```

Expected: FAIL with "Cannot find module './revisionPlanner'".

- [ ] **Step 4: Implement the agent**

Create `agents/revisionPlanner.ts`:

```ts
import { z } from 'zod';
import type { IAiApiService } from '../../_services/aiApi/types';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import { buildRevisionPlannerPrompt } from '../prompts/revisionPlannerPrompt';
import type { GeneratedMap, RevisionPlan } from '../graph/state';

const PlanSchema = z.object({
  strategy: z.enum(['patch', 'regenerate']),
  sourceAnalysisNeeded: z.boolean(),
  reason: z.string(),
});

interface RunArgs {
  currentMap: GeneratedMap;
  instruction: string;
  hasVectorStore: boolean;
  isChildMap: boolean;
}

interface RunOpts {
  aiService?: IAiApiService;
}

export async function runRevisionPlanner(args: RunArgs, opts: RunOpts = {}): Promise<RevisionPlan> {
  const ai = opts.aiService ?? getAgenticAiService(AgenticModels.intentRefiner);
  const prompt = buildRevisionPlannerPrompt(args);
  try {
    const raw = await ai.sendPrompt(prompt);
    return PlanSchema.parse(raw);
  } catch {
    return { strategy: 'regenerate', sourceAnalysisNeeded: false, reason: 'fallback: planner output invalid' };
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
yarn test amplify/functions/agentic-pipeline/agents/revisionPlanner.test.ts --run
```

Expected: 2 tests passed.

- [ ] **Step 6: Type-check**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

Expected: no errors.

- [ ] **Step 7: Hand back for review.**

---

## Task 4: Build `userEditPatcher` agent

**Files:**
- Create: `amplify/functions/agentic-pipeline/prompts/userEditPatcherPrompt.ts`
- Create: `amplify/functions/agentic-pipeline/agents/userEditPatcher.ts`
- Create: `amplify/functions/agentic-pipeline/agents/userEditPatcher.test.ts`

- [ ] **Step 1: Write the prompt builder**

Create `prompts/userEditPatcherPrompt.ts`:

```ts
import type { GeneratedMap, GenerationBrief } from '../graph/state';

interface BuildArgs {
  currentMap: GeneratedMap;
  instruction: string;
  brief: GenerationBrief | null;
}

export function buildUserEditPatcherPrompt({ currentMap, instruction, brief }: BuildArgs): string {
  const briefBlock = brief
    ? `Topic: ${brief.confirmedTopic}\nAudience: ${brief.targetAudience}\nScope: ${brief.scopeBoundaries}\n`
    : '';
  return `You are the User Edit Patcher. The user wants a focused change applied to an existing concept map. Apply the change and return the COMPLETE map (full nodes + edges arrays).

${briefBlock}
Current map (JSON):
${JSON.stringify(currentMap, null, 2)}

User instruction:
${instruction}

Rules:
- Preserve nodes/edges the user did not ask to change. Keep their ids stable.
- For new nodes, assign ids that do not collide with existing ids.
- Edge labels should still be specific verbs.
- The user's instruction overrides any structural defaults (depth, branching, node count). Do what the user asked.

Respond with ONLY valid JSON: { "nodes": [...], "edges": [...] }. No markdown.
`;
}
```

- [ ] **Step 2: Write the failing test**

Create `agents/userEditPatcher.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { runUserEditPatcher } from './userEditPatcher';
import type { GeneratedMap } from '../graph/state';

const currentMap: GeneratedMap = {
  nodes: [{ id: 1, label: 'A', description: 'a' }, { id: 2, label: 'B', description: 'b' }],
  edges: [{ from: 1, to: 2, label: 'has' }],
};

const generated = {
  nodes: [
    { id: 1, label: 'A', description: 'a' },
    { id: 2, label: 'B', description: 'b' },
    { id: 3, label: 'C', description: 'c' },
  ],
  edges: [
    { from: 1, to: 2, label: 'has' },
    { from: 1, to: 3, label: 'has' },
  ],
};

function fakeAi(graphResp: unknown) {
  return {
    sendPrompt: vi.fn(),
    generateGraph: vi.fn(async () => graphResp),
    generateArticle: vi.fn(),
  };
}

describe('runUserEditPatcher', () => {
  it('returns the patched map produced by the AI service', async () => {
    const ai = fakeAi(generated);
    const result = await runUserEditPatcher({
      currentMap,
      instruction: 'add a node C as a child of A',
      brief: null,
    }, { aiService: ai });
    expect(result.nodes).toHaveLength(3);
    expect(result.edges).toHaveLength(2);
    expect(ai.generateGraph).toHaveBeenCalledTimes(1);
    expect(ai.generateGraph.mock.calls[0][0]).toContain('add a node C');
  });

  it('throws when the AI service throws (so caller can mark error)', async () => {
    const ai = fakeAi(null);
    ai.generateGraph.mockRejectedValueOnce(new Error('boom'));
    await expect(runUserEditPatcher({ currentMap, instruction: 'x', brief: null }, { aiService: ai })).rejects.toThrow('boom');
  });
});
```

- [ ] **Step 3: Run the test to confirm it fails**

```bash
yarn test amplify/functions/agentic-pipeline/agents/userEditPatcher.test.ts --run
```

Expected: FAIL.

- [ ] **Step 4: Implement the agent**

Create `agents/userEditPatcher.ts`:

```ts
import type { IAiApiService } from '../../_services/aiApi/types';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import { buildUserEditPatcherPrompt } from '../prompts/userEditPatcherPrompt';
import type { GeneratedMap, GenerationBrief } from '../graph/state';

interface RunArgs {
  currentMap: GeneratedMap;
  instruction: string;
  brief: GenerationBrief | null;
}

interface RunOpts {
  aiService?: IAiApiService;
}

export async function runUserEditPatcher(args: RunArgs, opts: RunOpts = {}): Promise<GeneratedMap> {
  const ai = opts.aiService ?? getAgenticAiService(AgenticModels.patcher);
  const prompt = buildUserEditPatcherPrompt(args);
  const graph = await ai.generateGraph(prompt);
  return { nodes: graph.nodes, edges: graph.edges };
}
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
yarn test amplify/functions/agentic-pipeline/agents/userEditPatcher.test.ts --run
```

Expected: 2 tests passed.

- [ ] **Step 6: Type-check + hand back for review.**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

---

## Task 5: Extend Architect prompt with revision context

**Why:** The full-regen revision path reuses Architect, but Architect needs to know "here's the previous map and a user instruction to honor".

**Files:**
- Modify: `amplify/functions/agentic-pipeline/prompts/architectPrompt.ts`
- Modify: `amplify/functions/agentic-pipeline/prompts/promptBuilders.test.ts`

- [ ] **Step 1: Add a failing test in `promptBuilders.test.ts`**

Append to the existing `describe('buildArchitectPrompt', …)` block (or create one if absent):

```ts
import { buildArchitectPrompt } from './architectPrompt';

describe('buildArchitectPrompt — revision context', () => {
  const previousMap = {
    nodes: [{ id: 1, label: 'X', description: 'd' }],
    edges: [],
  };

  it('includes previousMap and userRevisionInstruction sections when provided', () => {
    const prompt = buildArchitectPrompt({
      brief,
      previousMap,
      userRevisionInstruction: 'replace the testing branch with deployment',
    });
    expect(prompt).toContain('PREVIOUS MAP');
    expect(prompt).toContain('"label": "X"');
    expect(prompt).toContain('USER REVISION INSTRUCTION');
    expect(prompt).toContain('replace the testing branch with deployment');
  });

  it('omits revision sections when not provided (back-compat with current callers)', () => {
    const prompt = buildArchitectPrompt({ brief });
    expect(prompt).not.toContain('PREVIOUS MAP');
    expect(prompt).not.toContain('USER REVISION INSTRUCTION');
  });
});
```

The existing `brief` const at the top of that file is reused; no new fixtures needed.

- [ ] **Step 2: Run the tests to confirm they fail**

```bash
yarn test amplify/functions/agentic-pipeline/prompts/promptBuilders.test.ts --run
```

Expected: 2 new tests fail.

- [ ] **Step 3: Modify `architectPrompt.ts` to accept and inject the new fields**

Update the function signature:

```ts
export function buildArchitectPrompt({
  brief,
  sourceAnalysis,
  parentConceptKey,
  validationResult,
  previousMap,
  userRevisionInstruction,
}: {
  brief: GenerationBrief;
  sourceAnalysis?: SourceAnalysis | null;
  parentConceptKey?: string | null;
  validationResult?: ValidationResult | null;
  previousMap?: GeneratedMap | null;
  userRevisionInstruction?: string | null;
}): string {
```

Add `import type { GeneratedMap } from '../graph/state';` to the existing import line.

After the existing `if (validationResult) { … }` block, before `return prompt;`, add:

```ts
  if (previousMap && userRevisionInstruction) {
    prompt += `\n\nPREVIOUS MAP (for revision context):\n${JSON.stringify(previousMap, null, 2)}\n\nUSER REVISION INSTRUCTION (must be honored):\n${userRevisionInstruction}\n\nProduce a successor map that respects the instruction. Keep good parts of the previous map where the instruction does not require change.`;
  }
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
yarn test amplify/functions/agentic-pipeline/prompts/promptBuilders.test.ts --run
```

Expected: all tests in that file pass (new + existing).

- [ ] **Step 5: Type-check + hand back for review.**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

---

## Task 6: Build `instructionComplianceChecker` agent

**Files:**
- Create: `amplify/functions/agentic-pipeline/prompts/instructionCompliancePrompt.ts`
- Create: `amplify/functions/agentic-pipeline/agents/instructionCompliance.ts`
- Create: `amplify/functions/agentic-pipeline/agents/instructionCompliance.test.ts`

- [ ] **Step 1: Write the prompt builder**

Create `prompts/instructionCompliancePrompt.ts`:

```ts
import type { GeneratedMap } from '../graph/state';

interface BuildArgs {
  instruction: string;
  previousMap: GeneratedMap;
  revisedMap: GeneratedMap;
}

export function buildInstructionCompliancePrompt({ instruction, previousMap, revisedMap }: BuildArgs): string {
  return `You are the Instruction Compliance Checker for a concept map editor.

The user asked for a change. Compare the previous map to the revised map and decide whether the change was actually applied.

User instruction:
${instruction}

Previous map (JSON):
${JSON.stringify(previousMap, null, 2)}

Revised map (JSON):
${JSON.stringify(revisedMap, null, 2)}

Respond with ONLY valid JSON in this shape:
{
  "followed": boolean,
  "addressed": ["which sub-asks were honored"],
  "missing":   ["which sub-asks were NOT honored"],
  "notes": "one or two sentences explaining what changed"
}
`;
}
```

- [ ] **Step 2: Write the failing test**

Create `agents/instructionCompliance.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { runInstructionCompliance } from './instructionCompliance';
import type { GeneratedMap } from '../graph/state';

const before: GeneratedMap = { nodes: [{ id: 1, label: 'A', description: 'a' }], edges: [] };
const after: GeneratedMap = { nodes: [
  { id: 1, label: 'A', description: 'a' },
  { id: 2, label: 'B', description: 'b' },
], edges: [{ from: 1, to: 2, label: 'has' }] };

function fakeAi(response: unknown) {
  return { sendPrompt: vi.fn(async () => response), generateGraph: vi.fn(), generateArticle: vi.fn() };
}

describe('runInstructionCompliance', () => {
  it('returns parsed result when LLM output is well-formed', async () => {
    const ai = fakeAi({ followed: true, addressed: ['add B'], missing: [], notes: 'added' });
    const result = await runInstructionCompliance({
      instruction: 'add a node B',
      previousMap: before,
      revisedMap: after,
    }, { aiService: ai });
    expect(result).toEqual({ followed: true, addressed: ['add B'], missing: [], notes: 'added' });
  });

  it('returns advisory unfollowed result when LLM output is malformed', async () => {
    const ai = fakeAi({ junk: true });
    const result = await runInstructionCompliance({
      instruction: 'x', previousMap: before, revisedMap: after,
    }, { aiService: ai });
    expect(result.followed).toBe(false);
    expect(result.notes).toMatch(/parse|invalid|fallback/i);
  });
});
```

- [ ] **Step 3: Run the test to confirm it fails**

```bash
yarn test amplify/functions/agentic-pipeline/agents/instructionCompliance.test.ts --run
```

Expected: FAIL.

- [ ] **Step 4: Implement the agent**

Create `agents/instructionCompliance.ts`:

```ts
import { z } from 'zod';
import type { IAiApiService } from '../../_services/aiApi/types';
import { AgenticModels, getAgenticAiService } from '../utils/aiClient';
import { buildInstructionCompliancePrompt } from '../prompts/instructionCompliancePrompt';
import type { GeneratedMap, InstructionComplianceResult } from '../graph/state';

const Schema = z.object({
  followed: z.boolean(),
  addressed: z.array(z.string()),
  missing: z.array(z.string()),
  notes: z.string(),
});

interface RunArgs {
  instruction: string;
  previousMap: GeneratedMap;
  revisedMap: GeneratedMap;
}

interface RunOpts {
  aiService?: IAiApiService;
}

export async function runInstructionCompliance(args: RunArgs, opts: RunOpts = {}): Promise<InstructionComplianceResult> {
  const ai = opts.aiService ?? getAgenticAiService(AgenticModels.intentRefiner);
  const prompt = buildInstructionCompliancePrompt(args);
  try {
    const raw = await ai.sendPrompt(prompt);
    return Schema.parse(raw);
  } catch {
    return { followed: false, addressed: [], missing: [args.instruction], notes: 'fallback: compliance check could not parse model output' };
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
yarn test amplify/functions/agentic-pipeline/agents/instructionCompliance.test.ts --run
```

Expected: 2 tests passed.

- [ ] **Step 6: Type-check + hand back for review.**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

---

## Task 7: Build `loadCurrentMap` util (transient-only)

**Files:**
- Create: `amplify/functions/agentic-pipeline/utils/loadCurrentMap.ts`
- Create: `amplify/functions/agentic-pipeline/utils/loadCurrentMap.test.ts`

- [ ] **Step 1: Write the failing test**

Create `utils/loadCurrentMap.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { loadTransientMap } from './loadCurrentMap';

describe('loadTransientMap', () => {
  it('returns parsed GeneratedMap from a session row with resultMapJson', () => {
    const session = { resultMapJson: JSON.stringify({ nodes: [{ id: 1, label: 'X', description: 'x' }], edges: [] }) };
    const result = loadTransientMap(session);
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0].label).toBe('X');
  });

  it('throws when resultMapJson is missing', () => {
    expect(() => loadTransientMap({ resultMapJson: null })).toThrow(/no current map/i);
  });

  it('throws when resultMapJson is invalid JSON', () => {
    expect(() => loadTransientMap({ resultMapJson: '{not-json' })).toThrow();
  });
});
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
yarn test amplify/functions/agentic-pipeline/utils/loadCurrentMap.test.ts --run
```

Expected: FAIL.

- [ ] **Step 3: Implement the util**

Create `utils/loadCurrentMap.ts`:

```ts
import type { GeneratedMap } from '../graph/state';

export interface SessionWithMap {
  resultMapJson?: string | null;
}

export function loadTransientMap(session: SessionWithMap): GeneratedMap {
  if (!session.resultMapJson) {
    throw new Error('No current map on session: cannot revise without a generated map');
  }
  const parsed = JSON.parse(session.resultMapJson);
  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    throw new Error('Session resultMapJson is not a GeneratedMap');
  }
  return parsed as GeneratedMap;
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
yarn test amplify/functions/agentic-pipeline/utils/loadCurrentMap.test.ts --run
```

Expected: 3 tests passed.

- [ ] **Step 5: Type-check + hand back for review.**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

---

## Task 8: Build the revision sub-graph

**Why:** This is the wiring task — it consumes everything from Tasks 1, 3, 4, 5, 6. It also defines two routing functions that are pure and testable in isolation.

**Files:**
- Create: `amplify/functions/agentic-pipeline/graph/revisionPipeline.ts`
- Create: `amplify/functions/agentic-pipeline/graph/revisionPipeline.test.ts`

- [ ] **Step 1: Write the failing routing-function tests**

Create `graph/revisionPipeline.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { routeAfterRevisionPlanner, routeAfterRevisionArchitect } from './revisionPipeline';
import { END } from '@langchain/langgraph';

describe('routeAfterRevisionPlanner', () => {
  it('routes to userEditPatcher on patch strategy', () => {
    expect(routeAfterRevisionPlanner({ revisionPlan: { strategy: 'patch', sourceAnalysisNeeded: false, reason: '' } } as any)).toBe('userEditPatcher');
  });

  it('routes to sourceAnalyst on regenerate when source analysis needed and vector store present', () => {
    expect(routeAfterRevisionPlanner({
      revisionPlan: { strategy: 'regenerate', sourceAnalysisNeeded: true, reason: '' },
      vectorStoreId: 'vs_123',
      sourceAnalysis: null,
    } as any)).toBe('sourceAnalyst');
  });

  it('routes to architect on regenerate when no source analysis is needed', () => {
    expect(routeAfterRevisionPlanner({
      revisionPlan: { strategy: 'regenerate', sourceAnalysisNeeded: false, reason: '' },
    } as any)).toBe('architect');
  });

  it('routes to architect on regenerate when source analysis already exists', () => {
    expect(routeAfterRevisionPlanner({
      revisionPlan: { strategy: 'regenerate', sourceAnalysisNeeded: true, reason: '' },
      sourceAnalysis: { keyConcepts: [], suggestedStructure: [] },
    } as any)).toBe('architect');
  });

  it('routes to END when no plan exists (defensive)', () => {
    expect(routeAfterRevisionPlanner({} as any)).toBe(END);
  });
});

describe('routeAfterRevisionArchitect', () => {
  it('routes to validator', () => {
    expect(routeAfterRevisionArchitect({} as any)).toBe('validator');
  });
});
```

- [ ] **Step 2: Run the tests to confirm they fail**

```bash
yarn test amplify/functions/agentic-pipeline/graph/revisionPipeline.test.ts --run
```

Expected: FAIL.

- [ ] **Step 3: Implement the sub-graph**

Create `graph/revisionPipeline.ts`:

```ts
import { StateGraph, START, END } from '@langchain/langgraph';
import type { BaseCheckpointSaver } from '@langchain/langgraph-checkpoint';
import { PipelineState } from './state';
import { writeMessage } from '../../_shared/utils/agenticMessages';
import { runRevisionPlanner } from '../agents/revisionPlanner';
import { runUserEditPatcher } from '../agents/userEditPatcher';
import { runInstructionCompliance } from '../agents/instructionCompliance';
import { architectNode } from '../agents/architect';
import { validatorNode } from '../agents/validator';
import { patcherNode } from '../agents/patcher';
import { sourceAnalystNode } from '../agents/sourceAnalyst';

async function revisionPlannerNode(state: typeof PipelineState.State): Promise<Partial<typeof PipelineState.State>> {
  if (!state.previousMap || !state.userRevisionInstruction) {
    return { error: 'Revision planner requires previousMap and userRevisionInstruction' };
  }
  await writeMessage(state.sessionId, 'assistant', 'Analyzing your edit request...', 'RevisionPlanner');

  const plan = await runRevisionPlanner({
    currentMap: state.previousMap,
    instruction: state.userRevisionInstruction,
    hasVectorStore: !!state.vectorStoreId,
    isChildMap: !!state.parentConceptKey,
  });

  await writeMessage(
    state.sessionId,
    'assistant',
    plan.strategy === 'patch' ? `Applying your edits (${plan.reason})...` : `Regenerating with your changes (${plan.reason})...`,
    'RevisionPlanner',
  );

  return { revisionPlan: plan, currentAgent: 'RevisionPlanner' };
}

async function userEditPatcherNode(state: typeof PipelineState.State): Promise<Partial<typeof PipelineState.State>> {
  if (!state.previousMap || !state.userRevisionInstruction) {
    return { error: 'User edit patcher requires previousMap and userRevisionInstruction' };
  }
  try {
    const revised = await runUserEditPatcher({
      currentMap: state.previousMap,
      instruction: state.userRevisionInstruction,
      brief: state.generationBrief,
    });
    await writeMessage(state.sessionId, 'assistant', `Edits applied: ${revised.nodes.length} nodes, ${revised.edges.length} edges.`, 'UserEditPatcher');
    return { generatedMap: revised, currentAgent: 'UserEditPatcher' };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: `User edit patcher failed: ${message.substring(0, 200)}` };
  }
}

async function instructionComplianceNode(state: typeof PipelineState.State): Promise<Partial<typeof PipelineState.State>> {
  if (!state.previousMap || !state.generatedMap || !state.userRevisionInstruction) {
    return { error: 'Compliance check requires previousMap, generatedMap, and instruction' };
  }
  const result = await runInstructionCompliance({
    instruction: state.userRevisionInstruction,
    previousMap: state.previousMap,
    revisedMap: state.generatedMap,
  });
  const summary = result.followed
    ? `Confirmed: your request was applied. ${result.notes}`
    : `Heads up: I may have missed parts of your request — ${result.missing.join('; ')}. ${result.notes}`;
  await writeMessage(state.sessionId, 'assistant', summary, 'InstructionCompliance');
  return { instructionCompliance: result, currentAgent: 'InstructionCompliance' };
}

export function routeAfterRevisionPlanner(state: typeof PipelineState.State): string {
  const plan = state.revisionPlan;
  if (!plan) return END;
  if (plan.strategy === 'patch') return 'userEditPatcher';
  if (plan.sourceAnalysisNeeded && state.vectorStoreId && !state.sourceAnalysis) return 'sourceAnalyst';
  return 'architect';
}

export function routeAfterRevisionArchitect(_state: typeof PipelineState.State): string {
  return 'validator';
}

function routeAfterValidator(state: typeof PipelineState.State): string {
  const verdict = state.validationResult?.verdict;
  if (verdict === 'PASS') return 'instructionCompliance';
  if (verdict === 'PATCH' && state.patchAttempts < 2) return 'patcher';
  if (verdict === 'REJECT_STRUCTURAL' || verdict === 'REJECT_QUALITY' || (verdict === 'PATCH' && state.patchAttempts >= 2)) {
    return 'architect';
  }
  return 'instructionCompliance';
}

function routeAfterPatcher(state: typeof PipelineState.State): string {
  if (state.error) return END;
  return 'validator';
}

export function buildRevisionPipeline(checkpointer: BaseCheckpointSaver) {
  const workflow = new StateGraph(PipelineState)
    .addNode('revisionPlanner', revisionPlannerNode)
    .addNode('userEditPatcher', userEditPatcherNode)
    .addNode('sourceAnalyst', sourceAnalystNode)
    .addNode('architect', architectNode)
    .addNode('validator', validatorNode)
    .addNode('patcher', patcherNode)
    .addNode('instructionCompliance', instructionComplianceNode)
    .addEdge(START, 'revisionPlanner')
    .addConditionalEdges('revisionPlanner', routeAfterRevisionPlanner, ['userEditPatcher', 'sourceAnalyst', 'architect', END])
    .addEdge('userEditPatcher', 'instructionCompliance')
    .addEdge('sourceAnalyst', 'architect')
    .addConditionalEdges('architect', routeAfterRevisionArchitect, ['validator'])
    .addConditionalEdges('validator', routeAfterValidator, ['patcher', 'architect', 'instructionCompliance'])
    .addConditionalEdges('patcher', routeAfterPatcher, ['validator', END])
    .addEdge('instructionCompliance', END);

  return workflow.compile({ checkpointer });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
yarn test amplify/functions/agentic-pipeline/graph/revisionPipeline.test.ts --run
```

Expected: 6 tests passed.

- [ ] **Step 5: Type-check + hand back for review.**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

---

## Task 9: Add `handleRevise` to handler

**Files:**
- Modify: `amplify/functions/agentic-pipeline/handler.ts`

- [ ] **Step 1: Extend `AgenticPipelineArgs` and add the discriminator**

In `handler.ts`, add to `AgenticPipelineArgs`:

```ts
  // Revise payload
  instruction?: string;
```

Update the `extractCognitoSub`/`handler` block. After the existing `if (args.userMessage)` line and before the `if (!args.topic)` line, insert:

```ts
    if (args.instruction) {
      return await handleRevise({
        sessionId,
        instruction: args.instruction,
        courseId: args.courseId ?? '',
        parentConceptKey: args.parentConceptKey,
        compositeMapId: args.compositeMapId,
      });
    }
```

- [ ] **Step 2: Implement `handleRevise`**

Add this function near `handleStart`:

```ts
import { buildRevisionPipeline } from './graph/revisionPipeline';
import { loadTransientMap } from './utils/loadCurrentMap';

interface ReviseArgs {
  sessionId: string;
  instruction: string;
  courseId: string;
  parentConceptKey?: string;
  compositeMapId?: string;
}

async function handleRevise({ sessionId, instruction, courseId, parentConceptKey, compositeMapId }: ReviseArgs): Promise<string> {
  const client = getAmplifyDataClient();
  const { data: session } = await client.models.AgenticSession.get({ id: sessionId });
  if (!session) return JSON.stringify({ error: 'Session not found' });

  await updateSessionStatus(sessionId, 'RUNNING');
  await writeMessage(sessionId, 'user', instruction);

  const previousMap = loadTransientMap(session);

  const checkpointer = new DynamoDBSaver(env.CHECKPOINT_TABLE_NAME);
  const graph = buildRevisionPipeline(checkpointer);
  const threadConfig: ThreadConfig = { configurable: { thread_id: `${session.threadId}_rev_${Date.now()}` } };

  await graph.invoke(
    {
      sessionId,
      userId: session.userId ?? 'local',
      previousMap,
      userRevisionInstruction: instruction,
      parentConceptKey: parentConceptKey ?? null,
      compositeMapId: compositeMapId ?? null,
      // Re-seed minimum brief context so userEditPatcher has it.
      generationBrief: null,
      vectorStoreId: session.vectorStoreId ?? null,
      assetPaths: [],
    },
    threadConfig,
  );

  return finalizeSession(sessionId, graph, threadConfig, session.vectorStoreId ?? null);
}
```

(Add `import { writeMessage } from '../_shared/utils/agenticMessages';` if not already imported — check the existing imports first.)

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit -p amplify/tsconfig.json
```

Expected: no errors.

- [ ] **Step 4: Run all backend tests**

```bash
yarn test amplify/functions/agentic-pipeline --run
```

Expected: all green.

- [ ] **Step 5: Hand back for review.** Note: `handleRevise` has no unit test — it's pure orchestration over already-tested pieces. End-to-end verification happens in Task 13.

---

## Task 10: Add `reviseMap` to `AgenticPipelineService`

**Files:**
- Modify: `src/services/agenticPipeline/types.ts`
- Modify: `src/services/agenticPipeline/AgenticPipeline.service.ts`
- Create: `src/services/agenticPipeline/AgenticPipeline.service.test.ts`

- [ ] **Step 1: Add `ReviseMapInput` to types**

In `types.ts`, add:

```ts
export interface ReviseMapInput {
  sessionId: string;
  courseId: string;
  instruction: string;
  parentConceptKey?: string | null;
  compositeMapId?: string | null;
}

export type RevisionStrategy = 'patch' | 'regenerate';
```

- [ ] **Step 2: Write the failing test**

Create `src/services/agenticPipeline/AgenticPipeline.service.test.ts`:

```ts
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { AgenticPipelineService } from './AgenticPipeline.service';

describe('AgenticPipelineService.reviseMap', () => {
  it('calls reviseAgenticMap mutation with the input args', async () => {
    const reviseAgenticMap = vi.fn(async () => ({ data: 'ok' }));
    const fakeClient = { mutations: { reviseAgenticMap } } as any;
    const service = new AgenticPipelineService(fakeClient);

    await service.reviseMap({
      sessionId: 's1',
      courseId: 'c1',
      instruction: 'add a node X',
      parentConceptKey: null,
      compositeMapId: 'cm1',
    });

    expect(reviseAgenticMap).toHaveBeenCalledWith({
      sessionId: 's1',
      courseId: 'c1',
      instruction: 'add a node X',
      parentConceptKey: null,
      compositeMapId: 'cm1',
    });
  });
});
```

- [ ] **Step 3: Run the test to confirm it fails**

```bash
yarn test src/services/agenticPipeline/AgenticPipeline.service.test.ts --run
```

Expected: FAIL with `service.reviseMap is not a function`.

- [ ] **Step 4: Implement `reviseMap`**

In `AgenticPipeline.service.ts`, add (and import `ReviseMapInput` from `./types`):

```ts
  async reviseMap(input: ReviseMapInput) {
    return (this.client.mutations as any).reviseAgenticMap({
      sessionId: input.sessionId,
      courseId: input.courseId,
      instruction: input.instruction,
      parentConceptKey: input.parentConceptKey ?? null,
      compositeMapId: input.compositeMapId ?? null,
    });
  }
```

- [ ] **Step 5: Run the test to verify it passes**

```bash
yarn test src/services/agenticPipeline/AgenticPipeline.service.test.ts --run
```

Expected: 1 test passed.

- [ ] **Step 6: Type-check the frontend**

```bash
yarn build
```

Expected: build succeeds (or fails for unrelated reasons; revert if your change is the cause).

- [ ] **Step 7: Hand back for review.**

---

## Task 11: Add `reviseMap` action to `useAgenticPipeline`

**Files:**
- Modify: `src/pages/AgenticCourse/hooks/useAgenticPipeline.ts`
- Create: `src/pages/AgenticCourse/hooks/useAgenticPipeline.test.ts`

- [ ] **Step 1: Write the failing hook test**

Create `src/pages/AgenticCourse/hooks/useAgenticPipeline.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('@/services/agenticPipeline', () => ({
  agenticPipelineService: {
    createSession: vi.fn(async () => 'session-1'),
    observeSessionStatus: vi.fn(() => ({ unsubscribe: vi.fn() })),
    observeMessages: vi.fn(() => ({ unsubscribe: vi.fn() })),
    startMapGeneration: vi.fn(),
    continueMapGeneration: vi.fn(),
    reviseMap: vi.fn(async () => ({ data: 'ok' })),
  },
}));

import { useAgenticPipeline } from './useAgenticPipeline';
import { agenticPipelineService } from '@/services/agenticPipeline';

describe('useAgenticPipeline.reviseMap', () => {
  beforeEach(() => vi.clearAllMocks());

  it('appends the user message, sets status running, calls service.reviseMap', async () => {
    const { result } = renderHook(() => useAgenticPipeline());

    // Seed sessionId so reviseMap has somewhere to send to.
    await act(async () => {
      result.current.attachToSession('session-1');
    });

    await act(async () => {
      await result.current.reviseMap({
        courseId: 'c1',
        instruction: 'rename root to X',
      });
    });

    expect(agenticPipelineService.reviseMap).toHaveBeenCalledWith({
      sessionId: 'session-1',
      courseId: 'c1',
      instruction: 'rename root to X',
      parentConceptKey: undefined,
      compositeMapId: undefined,
    });
    expect(result.current.status).toBe('running');
    expect(result.current.messages.some((m) => m.content === 'rename root to X' && m.role === 'user')).toBe(true);
  });

  it('sets error status if the service throws', async () => {
    (agenticPipelineService.reviseMap as any).mockRejectedValueOnce(new Error('boom'));
    const { result } = renderHook(() => useAgenticPipeline());
    await act(async () => result.current.attachToSession('session-1'));
    await act(async () => {
      await result.current.reviseMap({ courseId: 'c1', instruction: 'x' });
    });
    expect(result.current.status).toBe('error');
    expect(result.current.error).toMatch(/boom/);
  });
});
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
yarn test src/pages/AgenticCourse/hooks/useAgenticPipeline.test.ts --run
```

Expected: FAIL with `result.current.reviseMap is not a function`.

- [ ] **Step 3: Implement `reviseMap` in the hook**

In `useAgenticPipeline.ts`, near `continuePipeline`, add:

```ts
  const reviseMap = useCallback(async (input: { courseId: string; instruction: string; parentConceptKey?: string; compositeMapId?: string }) => {
    setState((prev) => {
      if (!prev.sessionId) return prev;
      return {
        ...prev,
        status: 'running',
        messages: [...prev.messages, buildLocalMessage(prev.sessionId, 'user', input.instruction)],
      };
    });
    try {
      const sessionId = stateRef.current.sessionId;
      if (!sessionId) return;
      await agenticPipelineService.reviseMap({
        sessionId,
        courseId: input.courseId,
        instruction: input.instruction,
        parentConceptKey: input.parentConceptKey,
        compositeMapId: input.compositeMapId,
      });
    } catch (err: any) {
      setState((prev) => ({ ...prev, status: 'error', error: err.message || 'Failed to revise map' }));
    }
  }, []);
```

Add `reviseMap` to the returned object.

- [ ] **Step 4: Run the test to verify it passes**

```bash
yarn test src/pages/AgenticCourse/hooks/useAgenticPipeline.test.ts --run
```

Expected: 2 tests passed.

- [ ] **Step 5: Hand back for review.**

---

## Task 12: Update `handleSendMessage` routing

**Why:** This is the bit that makes Story A's chat composer actually do something useful after `completed`.

**Files:**
- Modify: `src/pages/AgenticCourse/hooks/useAgenticWorkspace.ts`
- Create: `src/pages/AgenticCourse/hooks/useAgenticWorkspace.test.ts`

- [ ] **Step 1: Write the failing routing test**

Create `src/pages/AgenticCourse/hooks/useAgenticWorkspace.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const reviseMap = vi.fn();
const continuePipeline = vi.fn();
const startFreeFormChat = vi.fn();
const tryArticleRefinement = vi.fn(async () => false);

vi.mock('./useAgenticPipeline', () => ({
  useAgenticPipeline: () => ({
    sessionId: 'session-1',
    status: 'completed',
    messages: [],
    resultMapJson: JSON.stringify({ nodes: [], edges: [] }),
    resultValidationJson: null,
    vectorStoreId: null,
    error: null,
    attachedFiles: [],
    attachFile: vi.fn(),
    removeFile: vi.fn(),
    startNewCourse: vi.fn(),
    startChildMap: vi.fn(),
    startFreeFormChat,
    continuePipeline,
    addLocalMessage: vi.fn(),
    attachToSession: vi.fn(),
    reset: vi.fn(),
    reviseMap,
  }),
}));

vi.mock('./useArticleActions', () => ({
  useArticleActions: () => ({
    isBatchRunning: false,
    handleGenerateArticle: vi.fn(),
    handleGenerateAll: vi.fn(),
    tryArticleRefinement,
    resetArticleState: vi.fn(),
  }),
}));

// Stub the rest with minimum surface to avoid real wiring.
vi.mock('./useLoadCourse', () => ({ useLoadCourse: () => ({ state: { status: 'idle' }, refresh: vi.fn() }) }));
vi.mock('./useCourseCreation', () => ({ useCourseCreation: () => ({ showCreateModal: false, isCreating: false, handleCreateCourse: vi.fn(), createdCourseId: 'c1', uploadedAssetPaths: [] }) }));
vi.mock('./useNodeSidebarSelection', () => ({ useNodeSidebarSelection: () => ({ selectedNode: null, sidebarOpen: false, setSidebarOpen: vi.fn(), handleNodeClick: vi.fn() }) }));
vi.mock('./usePdfSidebar', () => ({ usePdfSidebar: () => ({ pdfSidebarProps: undefined, handleCitationClick: vi.fn() }) }));
vi.mock('./useSaveMap', () => ({ useSaveMap: () => ({ isSaving: false, saveError: null, isChildMapSave: false, handleSaveMap: vi.fn() }) }));
vi.mock('./useSelectedNodeArticle', () => ({ useSelectedNodeArticle: () => ({ articleState: { status: 'idle' }, selectedDbNode: null }) }));
vi.mock('./useChildMapPrepopulation', () => ({ useChildMapPrepopulation: vi.fn() }));

import { useAgenticWorkspace } from './useAgenticWorkspace';

describe('useAgenticWorkspace.handleSendMessage routing', () => {
  beforeEach(() => vi.clearAllMocks());

  it('calls reviseMap when status is completed and a result map exists', async () => {
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('shrink labels'));
    expect(reviseMap).toHaveBeenCalledWith({ courseId: 'c1', instruction: 'shrink labels', parentConceptKey: undefined, compositeMapId: undefined });
    expect(continuePipeline).not.toHaveBeenCalled();
    expect(startFreeFormChat).not.toHaveBeenCalled();
  });

  it('lets article refinement intercept first', async () => {
    tryArticleRefinement.mockResolvedValueOnce(true);
    const { result } = renderHook(() => useAgenticWorkspace({ courseId: 'c1', conceptKey: undefined, routeState: null, navigate: vi.fn() }));
    await act(async () => result.current.chat.onSendMessage('refine the article'));
    expect(reviseMap).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the tests to confirm they fail**

```bash
yarn test src/pages/AgenticCourse/hooks/useAgenticWorkspace.test.ts --run
```

Expected: FAIL — both `reviseMap` calls won't happen yet.

- [ ] **Step 3: Update the routing**

In `useAgenticWorkspace.ts`, modify `handleSendMessage` (currently lines 66–81):

```ts
  const handleSendMessage = useCallback(async (message: string) => {
    if (await articles.tryArticleRefinement(message)) return;

    // Story A: completed map + transient session → route to revision instead of continue.
    if (pipeline.status === 'completed' && pipeline.resultMapJson && effectiveCourseId) {
      pipeline.reviseMap({
        courseId: effectiveCourseId,
        instruction: message,
        parentConceptKey: conceptKey || undefined,
        compositeMapId: loadedCourseCompositeMapId,
      });
      return;
    }

    if (pipeline.sessionId) {
      pipeline.continuePipeline(message);
      return;
    }

    if (!effectiveCourseId) return;
    pipeline.startFreeFormChat({
      courseId: effectiveCourseId,
      topic: message,
      parentConceptKey: conceptKey || undefined,
      compositeMapId: loadedCourseCompositeMapId,
    });
  }, [articles, pipeline, effectiveCourseId, conceptKey, loadedCourseCompositeMapId]);
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
yarn test src/pages/AgenticCourse/hooks/useAgenticWorkspace.test.ts --run
```

Expected: 2 tests passed.

- [ ] **Step 5: Run all frontend + backend tests**

```bash
yarn test --run
```

Expected: all suites green.

- [ ] **Step 6: Hand back for review.**

---

## Task 13: Manual end-to-end smoke check

**Why:** Phase 1 is integration code at heart. After unit tests pass, we need a live run to confirm the wiring holds together.

**Files:**
- None (manual verification)

- [ ] **Step 1: Confirm the schema change deployed**

User's responsibility — they need to be running `npx ampx sandbox --stream-function-logs` in another terminal so the new `reviseAgenticMap` mutation is provisioned in their sandbox.

- [ ] **Step 2: Build the frontend**

```bash
yarn build
```

Expected: success.

- [ ] **Step 3: Walk through Story A**

User runs `yarn dev` and:
1. Navigates to `/create-agentic-course`.
2. Submits a course brief, waits for the map to generate.
3. With the map showing and `Save as Course` visible, types an edit instruction in the chat (e.g., "rename the root to 'Foundations'").
4. Verifies in the chat:
   - "Analyzing your edit request..." (RevisionPlanner)
   - "Applying your edits..." or "Regenerating with your changes..." (RevisionPlanner)
   - "Edits applied: N nodes, M edges." (UserEditPatcher) OR the regenerate chain (Architect → Validator → ...)
   - "Confirmed: your request was applied. ..." OR "Heads up: I may have missed parts ..." (InstructionCompliance)
5. Verifies the map on the canvas updates.
6. Clicks `Save as Course`. Verifies the saved course matches the revised map.

- [ ] **Step 4: Final type-check and test pass**

```bash
yarn build && npx tsc --noEmit -p amplify/tsconfig.json && yarn test --run
```

Expected: all green.

- [ ] **Step 5: Hand back for review.** Phase 1 is complete; the user reviews the diff and decides when/how to commit.

---

## Self-Review

**Spec coverage check (against `AGENTIC_MAP_EDITING_SPEC.md` §6 Phase 1):**

| Spec item | Task |
|---|---|
| 1. Add `reviseAgenticMap` mutation | Task 2 |
| 2. Add `handleRevise` in handler | Task 9 |
| 3. Add `revisionPlanner` agent + prompt | Task 3 |
| 4. Add `userEditPatcher` agent + prompt | Task 4 |
| 5. Extend Architect prompt | Task 5 |
| 6. Add `instructionComplianceChecker` agent + prompt | Task 6 |
| 7. Build revision sub-graph (patch + regen branches) | Task 8 |
| 8. Conditional source analysis on regen | Task 8 (routing function) |
| 9. `AgenticPipelineService.reviseMap` | Task 10 |
| 10. `useAgenticPipeline.reviseMap` | Task 11 |
| 11. Update `handleSendMessage` routing | Task 12 |
| 12. Surface revision strategy in chat | Task 8 (writeMessage in revisionPlannerNode) |
| State changes (revision fields) | Task 1 |
| Test infra for hook tests | Task 0 |
| Manual integration | Task 13 |

All Phase 1 spec items have a corresponding task.

**Type consistency check:** `RevisionPlan`, `RevisionStrategy`, `InstructionComplianceResult`, `GeneratedMap`, `GenerationBrief` are imported from `graph/state.ts` everywhere they appear. Service-layer `ReviseMapInput` and `RevisionStrategy` live in `src/services/agenticPipeline/types.ts` (frontend mirror, not imported across the boundary).

**No-placeholder check:** Every step contains either real code or a real shell command with expected output.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-09-agentic-map-editing-phase-1.md`.

Two execution options:

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review the diff between tasks, and you review the summary at each checkpoint. Fast iteration, smallest blast radius if any single task goes sideways.

**2. Inline Execution** — I execute tasks in this session sequentially with checkpoints every few tasks. Larger context per step, less back-and-forth.

Which approach?
