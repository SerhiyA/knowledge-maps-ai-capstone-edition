import { getAiApiService } from '../../_services/aiApi';
import { getVectorStoreService, type RagMode } from '../../_services/vectorStore';
import type { SourceCitation } from '../../_services/vectorStore';
import { log } from '../../_utils/logger';
import { SupportedAiModels } from '../types/aiModels';
import { filterCitationsByRelevance } from './filterCitationsByRelevance';

// Article generation runs two LLM calls per node: a file_search retrieval pass and a
// composition pass. Search benefits from the stronger model; composition stays on 5-mini.
const ARTICLE_SEARCH_MODEL: SupportedAiModels = SupportedAiModels.GPT_5_4_MINI;
const ARTICLE_WRITE_MODEL: SupportedAiModels = SupportedAiModels.GPT_5_MINI;

// Re-export so existing consumers (lambda handlers) keep importing SourceCitation from here.
export type { SourceCitation } from '../../_services/vectorStore';

export interface GenerateArticleOptions {
  courseId: string;
  compositeMapId: string;
  nodeId: string;
  nodeConceptKey: string;
  sessionId: string;
  refinementInstructions?: string | null;
  client: any;
  onProgress?: (message: string) => Promise<void>;
}

export interface GenerateArticleResult {
  success: boolean;
  articleId?: string;
  nodeLabel?: string;
  error?: string;
}

// ─── Orchestrator ──────────────────────────────────────────────────────────

export async function generateAgenticArticleCore(
  opts: GenerateArticleOptions,
): Promise<GenerateArticleResult> {
  const { client, courseId, compositeMapId, nodeId, nodeConceptKey, refinementInstructions, onProgress } = opts;

  try {
    const ctx = await loadArticleContext(client, { courseId, nodeId, nodeConceptKey, compositeMapId });
    await setNodeArticleStatus(client, nodeId, 'GENERATING');

    const placeholder = await upsertArticlePlaceholder(client, compositeMapId, nodeConceptKey);
    const existingCitations = readArticleCitations(placeholder.existingArticle);
    const isRefining = !!refinementInstructions && !!placeholder.existingArticle?.content;

    if (isRefining) {
      await onProgress?.(`Refining article for "${ctx.nodeLabel}"...`);
    } else {
      await onProgress?.(`Searching source files for "${ctx.nodeLabel}"...`);
      if (refinementInstructions) {
        log.warn('[generateAgenticArticleCore] Refinement requested but no existing article found, falling back to first-time generation');
      }
    }

    const search = ctx.vectorStoreId
      ? await searchSources(ctx.vectorStoreId, ctx.ragMode, ctx.nodeLabel, ctx.nodeDescription, existingCitations)
      : { excerpts: '', newCitations: [] as SourceCitation[] };

    const allCitations = [...existingCitations, ...search.newCitations];

    if (!isRefining) await onProgress?.(`Writing article for "${ctx.nodeLabel}"...`);

    const html = await composeArticle({
      topic: ctx.nodeLabel,
      description: ctx.nodeDescription,
      parentMapName: ctx.parentMapName,
      sourceExcerpts: search.excerpts,
      citations: allCitations,
      refinement: isRefining
        ? { existingContent: placeholder.existingArticle!.content, instructions: refinementInstructions! }
        : undefined,
    });

    const final = filterReferencedCitations(html, allCitations);
    await persistArticle(client, placeholder.articleId, final.html, final.citations);
    await setNodeArticleStatus(client, nodeId, 'READY');

    return { success: true, articleId: placeholder.articleId, nodeLabel: ctx.nodeLabel };
  } catch (error: any) {
    log.error('[generateAgenticArticleCore] Error:', error);
    const message = error?.message || 'Unknown error';
    await resetNodeOnError(client, nodeId);
    return { success: false, error: message };
  }
}

// ─── Loading ───────────────────────────────────────────────────────────────

interface ArticleContext {
  vectorStoreId: string | null;
  ragMode: RagMode;
  nodeLabel: string;
  nodeDescription: string;
  parentMapName: string;
}

async function loadArticleContext(
  client: any,
  opts: { courseId: string; nodeId: string; nodeConceptKey: string; compositeMapId: string },
): Promise<ArticleContext> {
  const [{ data: course }, { data: node }, { data: compositeMap }] = await Promise.all([
    client.models.Course.get({ id: opts.courseId }),
    client.models.Node.get({ id: opts.nodeId }),
    client.models.CompositeMap.get({ id: opts.compositeMapId }),
  ]);
  if (!course) throw new Error('Course not found');
  if (!node) throw new Error(`Node not found: ${opts.nodeId}`);

  return {
    vectorStoreId: (course as any).vectorStoreId || null,
    ragMode: (course as any).ragMode || 'VECTOR',
    nodeLabel: node.label || opts.nodeConceptKey,
    nodeDescription: node.description || '',
    parentMapName: (compositeMap as any)?.name || '',
  };
}

// ─── Article placeholder ───────────────────────────────────────────────────

interface ArticlePlaceholder {
  articleId: string;
  existingArticle: { id: string; content: string; sourceCitationsJson?: string } | null;
}

async function upsertArticlePlaceholder(
  client: any,
  compositeMapId: string,
  conceptKey: string,
): Promise<ArticlePlaceholder> {
  const { data: matches } = await client.models.Article.listArticleByCompositeMapIdAndConceptKey({
    compositeMapId,
    conceptKey: { eq: conceptKey },
  });
  const existing = (matches as any[])?.[0] ?? null;
  const now = new Date().toISOString();

  if (existing) {
    await client.models.Article.update({ id: existing.id, status: 'GENERATING', updatedAt: now } as any);
    return { articleId: existing.id, existingArticle: existing };
  }

  const { data: created } = await client.models.Article.create({
    conceptKey,
    content: '',
    compositeMapId,
    status: 'GENERATING',
    createdAt: now,
    updatedAt: now,
  } as any);
  const articleId = (created as any)?.id;
  if (!articleId) throw new Error('Failed to create article placeholder');
  return { articleId, existingArticle: null };
}

function readArticleCitations(article: ArticlePlaceholder['existingArticle']): SourceCitation[] {
  if (!article?.sourceCitationsJson) return [];
  try {
    const parsed = JSON.parse(article.sourceCitationsJson);
    return Array.isArray(parsed) ? (parsed as SourceCitation[]) : [];
  } catch {
    return [];
  }
}

// ─── Status transitions ────────────────────────────────────────────────────

async function setNodeArticleStatus(client: any, nodeId: string, status: 'GENERATING' | 'READY'): Promise<void> {
  await client.models.Node.update({ id: nodeId, articleStatus: status } as any);
}

async function resetNodeOnError(client: any, nodeId: string): Promise<void> {
  if (!nodeId) return;
  try {
    await client.models.Node.update({ id: nodeId, articleStatus: 'ERROR' } as any);
  } catch { /* ignore cleanup errors */ }
}

async function persistArticle(
  client: any,
  articleId: string,
  html: string,
  citations: SourceCitation[],
): Promise<void> {
  await client.models.Article.update({
    id: articleId,
    content: html,
    status: 'READY',
    sourceCitationsJson: citations.length > 0 ? JSON.stringify(citations) : undefined,
    updatedAt: new Date().toISOString(),
  } as any);
}

// ─── Search ────────────────────────────────────────────────────────────────

const DEFAULT_SCORE_THRESHOLD = 0.4;

function getScoreThreshold(): number {
  const raw = process.env.CITATION_SCORE_THRESHOLD;
  if (!raw) return DEFAULT_SCORE_THRESHOLD;
  const parsed = parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : DEFAULT_SCORE_THRESHOLD;
}

/** Drop citations whose retriever score is below the threshold. Citations without a score
 *  pass through unchanged (defensive — never silently drop what we can't rank). */
function filterByScore(citations: SourceCitation[], threshold: number): SourceCitation[] {
  return citations.filter((c) => c.score === undefined || c.score >= threshold);
}

/** Strip pipeline-internal fields (`score`, `fullText`) from citations before they leave
 *  this module. These exist only inside the in-memory quality-gate pipeline; the persisted
 *  and downstream-consumer shape is the original `{ fileName, pageNumber?, quote }`. */
function stripInternalFields(citations: SourceCitation[]): SourceCitation[] {
  return citations.map(({ score: _score, fullText: _fullText, ...rest }) => rest);
}

async function searchSources(
  vectorStoreId: string,
  ragMode: RagMode,
  nodeLabel: string,
  nodeDescription: string,
  existingCitations: SourceCitation[],
): Promise<{ excerpts: string; newCitations: SourceCitation[] }> {
  const result = await getVectorStoreService(ragMode).query({
    storeId: vectorStoreId,
    prompt: `Find detailed information about "${nodeLabel}" (${nodeDescription}). Extract relevant passages, examples, and explanations from the source material and quote them.`,
    model: ARTICLE_SEARCH_MODEL,
    maxOutputTokens: 8000,
  });

  // Stage 0 — dedup against citations already on the article record.
  const dedupedNew = result.citations.filter((c) =>
    !existingCitations.some((ec) => ec.fileName === c.fileName && ec.quote === c.quote),
  );

  // Stage 1 — score pre-filter. Free, deterministic. Drops chunks the retriever already
  // ranked low. Citations without a score pass through.
  const threshold = getScoreThreshold();
  const afterScore = filterByScore(dedupedNew, threshold);
  log.info(
    `[citation-filter] score-stage: kept=${afterScore.length} dropped=${dedupedNew.length - afterScore.length} (threshold=${threshold})`,
  );

  // Stage 2 — LLM judge. Catches semantic noise that scores well lexically (TOC, vocab,
  // navigation). One cheap batched call. Fail-open: any error returns the input unchanged.
  const afterJudge = await filterCitationsByRelevance(afterScore, {
    topic: nodeLabel,
    description: nodeDescription,
  });
  log.info(
    `[citation-filter] judge-stage: kept=${afterJudge.length} dropped=${afterScore.length - afterJudge.length}`,
  );

  // Strip internal-only fields (`score`, `fullText`) before returning. The composer and the
  // persistence layer continue to see the existing `{ fileName, pageNumber?, quote }` shape.
  return { excerpts: result.output, newCitations: stripInternalFields(afterJudge) };
}

// ─── Composition ───────────────────────────────────────────────────────────

interface ComposeArticleInput {
  topic: string;
  description: string;
  parentMapName: string;
  sourceExcerpts: string;
  citations: SourceCitation[];
  refinement?: { existingContent: string; instructions: string };
}

async function composeArticle(input: ComposeArticleInput): Promise<string> {
  const prompt = buildArticlePrompt(input);
  const aiService = getAiApiService(ARTICLE_WRITE_MODEL);
  const { html } = await aiService.generateArticle(prompt);
  if (!html) throw new Error('AI returned empty article');
  return html;
}

// ─── Prompt builder (single source for both fresh + refinement paths) ──────

function buildArticlePrompt(input: ComposeArticleInput): string {
  const isRefining = !!input.refinement;
  const intro = isRefining
    ? 'You are refining an existing educational article based on user feedback.'
    : `Generate a one-page educational article for the concept "${input.topic}" as valid HTML.`;
  const context = isRefining
    ? `Topic: ${input.topic}\nContext: ${input.description}\nParent course: ${input.parentMapName}`
    : `Context: ${input.description}\nThis concept is part of the "${input.parentMapName}" course.`;

  const refinementBlock = input.refinement
    ? `EXISTING ARTICLE:\n${input.refinement.existingContent}\n\nUSER REFINEMENT REQUEST:\n${input.refinement.instructions}`
    : '';

  const sourceBlock = input.sourceExcerpts ? `SOURCE MATERIAL (from file search):\n${input.sourceExcerpts}` : '';
  const citationContextBlock = formatCitationContext(input.citations, isRefining);

  const sections = [
    intro,
    context,
    refinementBlock,
    sourceBlock,
    citationContextBlock,
    formatRequirements(input.citations.length > 0, isRefining),
  ].filter(Boolean);

  return sections.join('\n\n');
}

function formatCitationContext(citations: SourceCitation[], isRefining: boolean): string {
  if (citations.length === 0) return '';
  const heading = isRefining ? 'Available source citations:' : 'Pre-existing source citations for this concept:';
  const lines = citations.map(
    (c, i) => `[${i + 1}] ${c.fileName}${c.pageNumber ? `, p. ${c.pageNumber}` : ''} — "${c.quote}"`,
  );
  return `${heading}\n${lines.join('\n')}`;
}

function formatRequirements(hasCitations: boolean, isRefining: boolean): string {
  const citationRule = hasCitations
    ? `CITATION MARKERS: You MUST cite the source material with inline superscript links.
   - Use only inline markers in the body: <sup><a href="#cite-N">[N]</a></sup>
   - DO NOT emit a <section class="citations"> block, a <h3>Sources</h3> header, or any list of sources at the end of the article. The application renders the sources list separately from citation metadata; emitting them here causes duplicate display.`
    : `DO NOT include any citation markers, footnotes, or source references — no [1], [2], <sup>, or <section class="citations">. No source material is available for this concept.`;

  const refinementGuidance = isRefining
    ? `- Generate an updated version of the article that addresses the user's refinement request.
- Preserve good content from the existing version where the refinement doesn't require changes.\n`
    : '';

  return `CRITICAL REQUIREMENTS:
${refinementGuidance}- OUTPUT FORMAT: Valid HTML fragment (not a full document). Use semantic tags: <h2>, <p>, <ul>, <li>, <code>, <pre>.
- ${citationRule}
- CODE SNIPPETS: Include only when the topic explicitly concerns programming. Wrap in <pre><code>. Each line on its own line with trailing \\n. Preserve indentation.
- LISTS: Use <ul>/<li> with pattern: <li><b>Topic:</b> Description text.</li>
- MATH: Use MathJax with \\(...\\) for inline and \\[...\\] for block math.
- No markdown. No quotes around response. Return only the HTML fragment.`;
}

// ─── Citation post-processing ──────────────────────────────────────────────

/**
 * Filter to citations the model actually referenced in the HTML, then renumber so
 * `[1], [2], ...` stays contiguous. If the model referenced everything (or nothing
 * at all), we keep the original list untouched.
 */
function filterReferencedCitations(
  html: string,
  citations: SourceCitation[],
): { html: string; citations: SourceCitation[] } {
  if (citations.length === 0) return { html, citations };

  const referencedIndices = new Set<number>();
  const citeRefPattern = /#cite-(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = citeRefPattern.exec(html)) !== null) {
    referencedIndices.add(parseInt(match[1], 10));
  }

  if (referencedIndices.size === 0 || referencedIndices.size === citations.length) {
    return { html, citations };
  }

  const sorted = Array.from(referencedIndices)
    .filter((i) => i >= 1 && i <= citations.length)
    .sort((a, b) => a - b);

  const filteredCitations = sorted.map((i) => citations[i - 1]);

  const indexMap = new Map<number, number>();
  sorted.forEach((oldIdx, pos) => indexMap.set(oldIdx, pos + 1));

  const renumberedHtml = html
    .replace(/href="#cite-(\d+)"/g, (m, num) => {
      const newIdx = indexMap.get(parseInt(num, 10));
      return newIdx !== undefined ? `href="#cite-${newIdx}"` : m;
    })
    .replace(/id="cite-(\d+)"/g, (m, num) => {
      const newIdx = indexMap.get(parseInt(num, 10));
      return newIdx !== undefined ? `id="cite-${newIdx}"` : m;
    })
    .replace(/<a[^>]*href="#cite-\d+"[^>]*>\[(\d+)\]<\/a>/g, (full, num) => {
      const newIdx = indexMap.get(parseInt(num, 10));
      return newIdx !== undefined ? full.replace(`[${num}]`, `[${newIdx}]`) : full;
    });

  return { html: renumberedHtml, citations: filteredCitations };
}
