import { z } from 'zod';
import type { IAiApiService } from '../../_services/aiApi/types';
import { getAiApiService } from '../../_services/aiApi';
import { SupportedAiModels } from '../../_shared/types/aiModels';

export type ArticleRefinementIntent = 'refine' | 'decline';

const Schema = z.object({
  intent: z.enum(['refine', 'decline']),
  reason: z.string(),
});

interface ClassifyArgs {
  instruction: string;
  articleLabel: string;
}

interface ClassifyOpts {
  aiService?: IAiApiService;
}

function buildPrompt({ instruction, articleLabel }: ClassifyArgs): string {
  return `You are an intent classifier. The user just received an article about "${articleLabel}" and was asked "Would you like to adjust anything?" or "Anything else?". Classify their reply.

Choose 'decline' when the user is clearly saying "no" — examples: "no", "nope", "thanks", "I'm good", "this is fine", "all set", "looks good", "no thanks", "we're done", "perfect, that's it".
Choose 'refine' when the user is asking for an actual change to the article — examples: "remove the X section", "make it shorter", "add an example for Y", "rephrase the intro", "I don't like the formulas part" (note: "I don't like X" is a refine — they want X changed).

If unsure, prefer 'refine' (false negative is cheaper than false positive — running a refinement the user didn't want is worse than asking for a small clarification).

User reply:
${instruction}

Respond with ONLY valid JSON in this shape:
{ "intent": "refine" | "decline", "reason": "one short sentence" }
`;
}

export async function classifyArticleRefinementIntent(
  args: ClassifyArgs,
  opts: ClassifyOpts = {},
): Promise<ArticleRefinementIntent> {
  // Use the cheapest available model — Gemini Flash Lite. Same tier as the pedagogical evaluator.
  const ai = opts.aiService ?? getAiApiService(SupportedAiModels.GEMINI_3_1_FLASH_LITE);
  try {
    const raw = await ai.sendPrompt(buildPrompt(args));
    const parsed = Schema.parse(raw);
    return parsed.intent;
  } catch {
    // Fail-open: on classifier error, treat as 'refine' so we don't accidentally
    // ignore a real refinement request because of a transient classifier failure.
    return 'refine';
  }
}
