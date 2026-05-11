import { z } from 'zod';
import type { IAiApiService } from '../../_services/aiApi/types';
import { getAiApiService } from '../../_services/aiApi';
import { SupportedAiModels } from '../../_shared/types/aiModels';
import type { SourceCitation } from '../../_services/vectorStore';

const Schema = z.object({
  keep: z.array(z.number()),
  reason: z.string().optional(),
});

interface JudgeContext {
  topic: string;
  description: string;
}

interface JudgeOpts {
  aiService?: IAiApiService;
}

function buildPrompt(citations: SourceCitation[], ctx: JudgeContext): string {
  const lines = citations
    .map((c, i) => {
      const text = c.fullText && c.fullText.trim() ? c.fullText : c.quote;
      return `[${i + 1}] file: ${c.fileName}\n${text}`;
    })
    .join('\n\n---\n\n');

  return `You are a citation quality judge for an educational article generator.

Article topic: ${ctx.topic}
Topic context: ${ctx.description}

Below are candidate citation chunks retrieved from source files. For each numbered citation, decide whether it is USEFUL CONTENT about the topic, or NOISE (table of contents, page header, vocabulary/index entry, copyright notice, navigation text, citations-only block, glossary stub).

Examples of NOISE:
- "Chapter 5 ......................................................... 88"
- "ethics — see chapters 3, 5, 11"
- "Index: A — Aristotle 12, autonomy 45, axiology 78"
- "Table of Contents"
- "Copyright © 2024"

Examples of USEFUL CONTENT:
- A paragraph explaining a concept
- A passage giving an example
- A definition with substance
- A historical or technical narrative

Return ONLY valid JSON in this shape:
{ "keep": [list of citation numbers (1-indexed) that are USEFUL CONTENT], "reason": "one short sentence about the call" }

If unsure, lean toward keeping (false negatives are cheaper than false positives — wrongly dropping a real citation hurts the article more than wrongly keeping a noisy one).

Citations:
${lines}
`;
}

/**
 * Drop citations the LLM judges as noise (TOC, vocab pages, navigation, etc.).
 * Pure function: makes one batched LLM call, returns the surviving citations.
 *
 * Fail-open by design: any error (LLM throws, schema parse fails, etc.) returns
 * the input unchanged. We'd rather keep noise than silently drop real content.
 */
export async function filterCitationsByRelevance(
  citations: SourceCitation[],
  ctx: JudgeContext,
  opts: JudgeOpts = {},
): Promise<SourceCitation[]> {
  if (citations.length === 0) return citations;

  const ai = opts.aiService ?? getAiApiService(SupportedAiModels.GEMINI_3_1_FLASH_LITE);

  try {
    const raw = await ai.sendPrompt(buildPrompt(citations, ctx));
    const parsed = Schema.parse(raw);
    const keptIndices = parsed.keep.filter(
      (n) => Number.isInteger(n) && n >= 1 && n <= citations.length,
    );
    return keptIndices.map((n) => citations[n - 1]);
  } catch {
    return citations; // fail-open
  }
}
