/**
 * Parse JSON from an LLM response, stripping markdown code fences if present.
 * LLMs often wrap JSON in ```json ... ``` despite being told not to.
 */
export function parseLlmJson(raw: unknown): any {
  if (typeof raw !== 'string') return raw;

  let text = raw.trim();

  // Strip markdown code fences: ```json ... ``` or ``` ... ```
  // Non-anchored regex to handle extra text before/after fences
  const fenceMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }

  return JSON.parse(text);
}
