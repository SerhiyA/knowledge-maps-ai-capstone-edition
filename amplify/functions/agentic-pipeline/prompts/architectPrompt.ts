import type { GeneratedMap, GenerationBrief, SourceAnalysis, ValidationResult } from '../graph/state';
import { formatArchitectSourceContext, formatRegenerationFeedback } from './shared';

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
  const isChildMap = !!parentConceptKey;
  const nodeCount = isChildMap ? '8-15' : '15-25';
  const rootChildren = isChildMap ? '3-5' : '4-6';
  const grandchildren = isChildMap ? '1-3' : '2-4';
  const scopeInstruction = isChildMap
    ? `You are generating a CHILD MAP that explores "${brief.confirmedTopic}" in depth. This is a detailed sub-map of a larger course — focus on the specific sub-concepts, techniques, and details within this concept. Do not repeat high-level concepts from the parent map.`
    : `You are a concept map architect. You create hierarchical concept maps that serve as advance organizers — cognitive scaffolds that prepare learners for deeper study.`;

  let prompt = `${scopeInstruction}

Topic: ${brief.confirmedTopic}
Target audience: ${brief.targetAudience}
Scope: ${brief.scopeBoundaries}
Focus question: ${brief.focusQuestion}
Course context: ${brief.courseDescription}
${brief.userInstructions.length > 0 ? `User instructions: ${brief.userInstructions.join('; ')}` : ''}

STRUCTURAL RULES (strict requirements):
- Root concept label MUST be exactly: "${brief.confirmedTopic}"
- Root must have exactly ${rootChildren} direct children
- Each first-level child must have ${grandchildren} children of their own
- Total concepts: ${nodeCount}
- Acyclic tree (each non-root node has exactly 1 parent)
- No duplicate node labels

NODE LABEL RULES (critical for map quality):
- Each node label represents ONE concept — never combine topics with "&", "/", "and", or parenthetical alternatives
- Labels should be SHORT (1-4 words). Think "concept name", not "chapter heading"
- BAD: "REST & gRPC (synchronous patterns)" — this is 3 concepts merged into one label
- BAD: "Anti-patterns & migration strategies" — this is 2 unrelated topics forced together
- BAD: "Benefits & trade-offs vs. monoliths" — this is a comparison, not a concept
- GOOD: "REST APIs", "Service Discovery", "Circuit Breaker", "Event Sourcing", "Bounded Context"
- If two concepts are related, make them SEPARATE nodes connected by an edge

DESCRIPTION RULES:
- 1-2 short sentences explaining WHAT the concept is and WHY it matters
- Keep descriptions under 30 words
- Write for a learner encountering the concept for the first time

EDGE LABEL RULES:
- Use specific, varied relationship verbs (e.g., "enables", "decomposes into", "requires")
- Do NOT use generic labels like "includes", "relates to", "has" more than once
- Each edge should form a readable proposition: "Parent → label → Child"

# Example — JavaScript concept map:

{
  "nodes": [
    { "id": 1, "label": "JavaScript", "description": "Programming language for creating dynamic and interactive web content." },
    { "id": 2, "label": "Syntax and Variables", "description": "The rules for writing JavaScript and defining data containers." },
    { "id": 3, "label": "Functions and Scope", "description": "Reusable blocks of logic and how variables are accessed." },
    { "id": 4, "label": "Arrays and Objects", "description": "Data structures for grouping values and key-value pairs." },
    { "id": 5, "label": "DOM Manipulation", "description": "Changing content and structure of webpages dynamically." },
    { "id": 6, "label": "Async Programming", "description": "Managing operations that complete in the future." },
    { "id": 7, "label": "Variables", "description": "Named containers for storing data values." },
    { "id": 8, "label": "Data Types", "description": "Primitive and complex types like string, number, object." },
    { "id": 9, "label": "Scope and Hoisting", "description": "Rules determining variable visibility and declaration lifting." },
    { "id": 10, "label": "Closures", "description": "Functions that retain access to outer scope variables." },
    { "id": 11, "label": "Arrow Functions", "description": "Compact syntax for writing functions." },
    { "id": 12, "label": "Prototypes", "description": "Inheritance mechanism for sharing behavior between objects." },
    { "id": 13, "label": "Classes", "description": "Blueprint syntax for creating objects with shared structure." },
    { "id": 14, "label": "Selectors", "description": "Methods to access specific HTML elements from JavaScript." },
    { "id": 15, "label": "Event Listeners", "description": "Reacting to user actions like clicks or input." },
    { "id": 16, "label": "DOM Updates", "description": "Changing text, structure, and element properties." },
    { "id": 17, "label": "Promises", "description": "Objects representing eventual completion of async operations." },
    { "id": 18, "label": "Async/Await", "description": "Syntax for writing asynchronous code that reads like synchronous." },
    { "id": 19, "label": "Fetch API", "description": "Browser API for making HTTP requests." }
  ],
  "edges": [
    { "from": 1, "to": 2, "label": "defines" },
    { "from": 1, "to": 3, "label": "organizes logic through" },
    { "from": 1, "to": 4, "label": "structures data with" },
    { "from": 1, "to": 5, "label": "manipulates pages via" },
    { "from": 1, "to": 6, "label": "handles timing with" },
    { "from": 2, "to": 7, "label": "declares" },
    { "from": 2, "to": 8, "label": "specifies" },
    { "from": 3, "to": 9, "label": "manages" },
    { "from": 3, "to": 10, "label": "creates" },
    { "from": 3, "to": 11, "label": "simplifies with" },
    { "from": 4, "to": 12, "label": "inherits via" },
    { "from": 4, "to": 13, "label": "defines with" },
    { "from": 5, "to": 14, "label": "queries with" },
    { "from": 5, "to": 15, "label": "responds through" },
    { "from": 5, "to": 16, "label": "modifies via" },
    { "from": 6, "to": 17, "label": "returns" },
    { "from": 6, "to": 18, "label": "simplifies with" },
    { "from": 6, "to": 19, "label": "fetches data with" }
  ]
}

Notice: every label is 1-4 words, each node is ONE concept, descriptions are concise.

Respond with ONLY valid JSON in the same format. No markdown, no explanation.`;

  if (sourceAnalysis) {
    prompt += `\n\n${formatArchitectSourceContext(sourceAnalysis)}`;
  }

  if (validationResult) {
    const feedback = formatRegenerationFeedback(validationResult);
    if (feedback) {
      prompt += `\n\n${feedback}`;
    }
  }

  if (previousMap && userRevisionInstruction) {
    prompt += `\n\nPREVIOUS MAP (for revision context):\n${JSON.stringify(previousMap, null, 2)}\n\nUSER REVISION INSTRUCTION (must be honored):\n${userRevisionInstruction}\n\nProduce a successor map that respects the instruction. Keep good parts of the previous map where the instruction does not require change.`;
  } else if (previousMap && validationResult) {
    // Validation-failure regeneration: hand the model the topology it just produced so
    // it knows what failed without having to re-derive it from the feedback text alone.
    // Framing is neutral — reuse what worked, revise where the feedback above suggests.
    prompt += `\n\nPREVIOUS ATTEMPT (failed validation — see feedback above):
${JSON.stringify(previousMap, null, 2)}

Reuse the parts of this map that work. Revise where the feedback above identifies issues. If the feedback suggests candidate concepts to lift source-grounding coverage, you may optionally swap 1-2 in — only when they integrate naturally into the structure.`;
  }

  return prompt;
}

