import type { SourceAnalysis, ValidationResult } from '../graph/state';

export function formatArchitectSourceContext(sourceAnalysis: SourceAnalysis): string {
  const conceptsList = sourceAnalysis.keyConcepts
    .map((c) => `- ${c.concept}: ${c.atomicFacts[0] || ''}`)
    .join('\n');

  return `SOURCE MATERIAL CONTEXT:
The following key concepts were extracted from uploaded source files. Use them as guidance for what to cover, but keep each node focused on a SINGLE concept. Do not try to fit every extracted concept into the map — select the most important ones for an overview.

Suggested sub-topics: ${sourceAnalysis.suggestedStructure.join(', ')}

Key concepts from sources:
${conceptsList}`;
}

export function formatRegenerationFeedback(validation: ValidationResult): string {
  const feedbackParts: string[] = [];

  if (validation.tier1 && !validation.tier1.passed) {
    feedbackParts.push('STRUCTURAL ISSUES (must fix):\n' +
      validation.tier1.failures.map((f) => `- ${f}`).join('\n'));
  }

  if (validation.tier2?.failedDimensions?.length) {
    const qualityFailures = validation.tier2.failedDimensions
      .map((dim) => {
        const score = (validation.tier2!.scores as any)[dim];
        return `- ${dim}: ${score?.reasoning}`;
      })
      .join('\n');
    feedbackParts.push('QUALITY ISSUES:\n' + qualityFailures);
  }

  if (feedbackParts.length === 0) return '';

  return `IMPORTANT: A previous version of this map failed validation. Avoid these specific issues:
${feedbackParts.join('\n\n')}`;
}

