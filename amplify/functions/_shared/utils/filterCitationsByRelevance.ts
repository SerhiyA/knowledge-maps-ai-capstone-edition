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

Below are candidate citation chunks retrieved from source files. For each numbered citation, decide whether it is USEFUL CONTENT from the source material, or NOISE.

NOISE categories (reject):
1. Table of contents — both dotted-leader and non-dotted TOC rows, and multi-line contents blocks.
2. Index / glossary / vocabulary entries — page-number lists, "see also" cross-refs.
3. Navigation, page headers/footers, copyright notices.
4. AI-assistant / model response prose — text that reads like an LLM reply rather than book content. These are particularly tricky because they often talk fluently about the topic.
5. Bare section headings without body text — a heading-only chunk has no substance to cite.
6. Citations-only blocks (footnotes, bibliography rows).

Examples of NOISE:
- "Chapter 5 ......................................................... 88"                          (dotted TOC row)
- "Chapter 5: Building event pipelines    88"                                                       (non-dotted TOC row)
- "Contents\\n1 Introduction 1\\n2 Observability 23\\n3 Pipelines 47"                                 (multi-line contents block)
- "ethics — see chapters 3, 5, 11"                                                                  (index cross-ref)
- "Index: A — Aristotle 12, autonomy 45, axiology 78"                                               (index entry)
- "Table of Contents"                                                                               (TOC heading)
- "Copyright © 2024"                                                                                (front matter)
- "Here's the most relevant source material I found on observability for event-driven systems. The clearest statement is from the…"   (AI-assistant prose — reject even though it names the topic)
- "Based on the search results, the book covers three main areas…"                                  (model response, not source text)
- "## Core definition and tooling requirements"                                                     (heading-only, no body)
- "Observability for Event-Driven Systems"                                                          (bare title/heading)

Examples of USEFUL CONTENT:
- A paragraph explaining a concept
- A passage giving an example
- A definition with substance
- A historical or technical narrative

Heuristics for distinguishing AI-assistant prose from source content:
- First-person framing or meta-commentary ("Here's…", "I found…", "Based on the search…", "the most relevant passage…") strongly indicates a model response, not book text.
- Markdown headings (##, ###) inside a chunk usually indicate AI output — books extract as plain text.
- Source content describes the subject; AI prose describes what the AI is doing or what was retrieved.

Return ONLY valid JSON in this shape:
{ "keep": [list of citation numbers (1-indexed) that are USEFUL CONTENT], "reason": "one short sentence about the call" }

If genuinely uncertain between two real-content interpretations, lean toward keeping. But do NOT keep AI-assistant prose, TOC rows, or heading-only chunks just because they mention the topic — those are clearly noise.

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
