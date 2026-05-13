import type { ValidationResult } from '../graph/state';

/**
 * Build a user-facing "things to review" summary from a {@link ValidationResult}.
 *
 * Used when the pipeline terminates with a non-perfect map (architect-attempt cap
 * reached on `PATCH`) so the user receives a usable map *plus* actionable notes
 * on what didn't reach perfect quality. Returns `null` when there's genuinely
 * nothing to flag — the caller can then emit a simple "ready" message.
 *
 * Output format is plain-text-with-newlines (the chat panel renders messages
 * with `whitespace-pre-wrap`; no markdown is rendered). Lists use `-` bullets.
 */
export function buildPolishNotes(validation: ValidationResult): string | null {
  const sections: string[] = [];

  const tier3 = validation.tier3;
  if (tier3) {
    if (tier3.contradictions.length > 0) {
      sections.push(
        `Possible factual issues (please verify against your sources):\n${tier3.contradictions.map((c) => `- ${c}`).join('\n')}`,
      );
    }
    if (tier3.ungroundedConcepts.length > 0) {
      sections.push(
        `Nodes not grounded in your sources (they may be useful general knowledge, or you may want to remove them):\n${tier3.ungroundedConcepts.map((c) => `- ${c}`).join('\n')}`,
      );
    }
    if (tier3.missingConcepts.length > 0) {
      sections.push(
        `Source-material concepts not yet covered in the map:\n${tier3.missingConcepts.map((c) => `- ${c}`).join('\n')}`,
      );
    }
  }

  if (validation.tier2) {
    const imperfectDims = Object.entries(validation.tier2.scores).filter(
      ([, s]) => s.score < 3,
    );
    if (imperfectDims.length > 0) {
      sections.push(
        `Quality dimensions that could be sharper:\n${imperfectDims
          .map(([dim, s]) => `- ${dim} (${s.score}/3): ${s.reasoning}`)
          .join('\n')}`,
      );
    }
  }

  if (sections.length === 0) return null;

  return [
    "Here are a few things you might want to review — each is the AI's own observation, so it could also be wrong:",
    sections.join('\n\n'),
    "You can ask me to fix any of these (for example: \"add a node about X\" or \"reword the Y branch\"), or use the map as-is.",
  ].join('\n\n');
}
