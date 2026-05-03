import OpenAI from 'openai';
import { SupportedAiModels } from '../types/aiModels';

// Article generation runs two LLM calls per node: a file_search retrieval pass and a
// composition pass. Search benefits from the stronger model; composition stays on 5-mini.
const ARTICLE_SEARCH_MODEL: SupportedAiModels = SupportedAiModels.GPT_5_4_MINI;
const ARTICLE_WRITE_MODEL: SupportedAiModels = SupportedAiModels.GPT_5_MINI;

export interface SourceCitation {
  fileName: string;
  pageNumber?: number;
  quote: string;
}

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

function buildArticlePrompt(
  topic: string,
  description: string,
  parentMapName: string,
  sourceExcerpts: string,
  existingCitations: SourceCitation[],
): string {
  let citationContext = '';
  if (existingCitations.length > 0) {
    citationContext = '\n\nPre-existing source citations for this concept:\n' +
      existingCitations.map((c, i) =>
        `[${i + 1}] ${c.fileName}${c.pageNumber ? `, p. ${c.pageNumber}` : ''} — "${c.quote}"`
      ).join('\n');
  }

  const hasCitations = existingCitations.length > 0;
  const citationRequirement = hasCitations
    ? `2. CITATION MARKERS: You MUST cite the source material with inline superscript links.
   - Use only inline markers in the body: <sup><a href="#cite-N">[N]</a></sup>
   - DO NOT emit a <section class="citations"> block, a <h3>Sources</h3> header, or any list of sources at the end of the article. The application renders the sources list separately from citation metadata; emitting them here causes duplicate display.`
    : `2. DO NOT include any citation markers, footnotes, or source references — no [1], [2], <sup>, or <section class="citations">. No source material is available for this concept.`;

  return `Generate a one-page educational article for the concept "${topic}" as valid HTML.
Context: ${description}
This concept is part of the "${parentMapName}" course.

${sourceExcerpts ? `SOURCE MATERIAL (from file search):\n${sourceExcerpts}\n` : ''}
${citationContext}

CRITICAL REQUIREMENTS:

1. OUTPUT FORMAT: Valid HTML fragment (not a full document). Use semantic tags: <h2>, <p>, <ul>, <li>, <code>, <pre>.

${citationRequirement}

3. CODE SNIPPETS: Include only when the topic explicitly concerns programming.
   - Wrap in <pre><code>
   - Each line on its own line with trailing \\n
   - Preserve indentation

4. LISTS: Use <ul>/<li> with pattern: <li><b>Topic:</b> Description text.</li>

5. MATH: Use MathJax with \\(...\\) for inline and \\[...\\] for block math.

6. No markdown. No quotes around response. Return only the HTML fragment.`;
}

function buildRefinementPrompt(
  topic: string,
  description: string,
  parentMapName: string,
  existingContent: string,
  refinementInstructions: string,
  sourceExcerpts: string,
  existingCitations: SourceCitation[],
): string {
  let citationContext = '';
  if (existingCitations.length > 0) {
    citationContext = '\n\nAvailable source citations:\n' +
      existingCitations.map((c, i) =>
        `[${i + 1}] ${c.fileName}${c.pageNumber ? `, p. ${c.pageNumber}` : ''} — "${c.quote}"`
      ).join('\n');
  }

  const hasCitations = existingCitations.length > 0;
  const citationRequirement = hasCitations
    ? `4. CITATION MARKERS: Cite the source material with inline superscript links.
   - Use only inline markers in the body: <sup><a href="#cite-N">[N]</a></sup>
   - DO NOT emit a <section class="citations"> block, a <h3>Sources</h3> header, or any list of sources at the end of the article. The application renders the sources list separately from citation metadata; emitting them here causes duplicate display.`
    : `4. DO NOT include any citation markers, footnotes, or source references — no [1], [2], <sup>, or <section class="citations">. No source material is available for this concept.`;

  return `You are refining an existing educational article based on user feedback.

Topic: ${topic}
Context: ${description}
Parent course: ${parentMapName}

EXISTING ARTICLE:
${existingContent}

USER REFINEMENT REQUEST:
${refinementInstructions}

${sourceExcerpts ? `SOURCE MATERIAL (from file search):\n${sourceExcerpts}\n` : ''}
${citationContext}

CRITICAL REQUIREMENTS:

1. Generate an updated version of the article that addresses the user's refinement request.
2. Preserve good content from the existing version where the refinement doesn't require changes.
3. OUTPUT FORMAT: Valid HTML fragment (not a full document). Use semantic tags: <h2>, <p>, <ul>, <li>, <code>, <pre>.
${citationRequirement}
5. CODE SNIPPETS: Include only when the topic explicitly concerns programming. Wrap in <pre><code>.
6. LISTS: Use <ul>/<li> with pattern: <li><b>Topic:</b> Description text.</li>
7. MATH: Use MathJax with \\(...\\) for inline and \\[...\\] for block math.
8. No markdown. No quotes around response. Return only the HTML fragment.`;
}

function filterReferencedCitations(
  html: string,
  citations: SourceCitation[],
): { html: string; citations: SourceCitation[] } {
  if (citations.length === 0) return { html, citations };

  const referencedIndices = new Set<number>();
  const citeRefPattern = /#cite-(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = citeRefPattern.exec(html)) !== null) {
    referencedIndices.add(parseInt(m[1], 10));
  }

  if (referencedIndices.size === 0 || referencedIndices.size === citations.length) {
    return { html, citations };
  }

  const sorted = Array.from(referencedIndices)
    .filter(i => i >= 1 && i <= citations.length)
    .sort((a, b) => a - b);

  const filteredCitations = sorted.map(i => citations[i - 1]);

  const indexMap = new Map<number, number>();
  sorted.forEach((oldIdx, pos) => indexMap.set(oldIdx, pos + 1));

  let renumbered = html
    .replace(/href="#cite-(\d+)"/g, (_match, num) => {
      const newIdx = indexMap.get(parseInt(num, 10));
      return newIdx !== undefined ? `href="#cite-${newIdx}"` : _match;
    })
    .replace(/id="cite-(\d+)"/g, (_match, num) => {
      const newIdx = indexMap.get(parseInt(num, 10));
      return newIdx !== undefined ? `id="cite-${newIdx}"` : _match;
    });

  renumbered = renumbered.replace(
    /<a[^>]*href="#cite-\d+"[^>]*>\[(\d+)\]<\/a>/g,
    (full, num) => {
      const newIdx = indexMap.get(parseInt(num, 10));
      return newIdx !== undefined ? full.replace(`[${num}]`, `[${newIdx}]`) : full;
    },
  );

  return { html: renumbered, citations: filteredCitations };
}

export async function generateAgenticArticleCore(
  opts: GenerateArticleOptions,
): Promise<GenerateArticleResult> {
  const { courseId, compositeMapId, nodeId, nodeConceptKey, refinementInstructions, client, onProgress } = opts;
  const isRefinement = !!refinementInstructions;

  try {
    // 1. Read Course to get vectorStoreId
    const { data: course } = await client.models.Course.get({ id: courseId });
    if (!course) throw new Error('Course not found');
    const vectorStoreId = (course as any).vectorStoreId || null;

    // 2. Read Node by primary key
    const { data: node } = await client.models.Node.get({ id: nodeId }) as any;
    if (!node) throw new Error(`Node not found: ${nodeId}`);

    const nodeLabel = node.label || nodeConceptKey;
    const nodeDescription = node.description || '';

    // 3. Update Node.articleStatus → GENERATING
    await client.models.Node.update({ id: node.id, articleStatus: 'GENERATING' } as any);

    // 4. Create/update Article placeholder via the (compositeMapId, conceptKey) GSI.
    const { data: articleMatches } = await client.models.Article.listArticleByCompositeMapIdAndConceptKey({
      compositeMapId,
      conceptKey: { eq: nodeConceptKey },
    });
    const existingArticle = (articleMatches as any[])?.[0];

    // Read existing citations from the Article (not the Node)
    let existingCitations: SourceCitation[] = [];
    if (existingArticle?.sourceCitationsJson) {
      try {
        const parsed = JSON.parse(existingArticle.sourceCitationsJson);
        if (Array.isArray(parsed)) existingCitations = parsed;
      } catch { /* ignore */ }
    }

    let existingArticleContent = '';
    const effectiveIsRefinement = isRefinement && existingArticle?.content;
    if (effectiveIsRefinement) {
      existingArticleContent = existingArticle.content;
    } else if (isRefinement) {
      console.warn('[generateAgenticArticleCore] Refinement requested but no existing article found, falling back to first-time generation');
    }

    let articleId: string;
    if (existingArticle) {
      await client.models.Article.update({
        id: existingArticle.id,
        status: 'GENERATING',
        updatedAt: new Date().toISOString(),
      } as any);
      articleId = existingArticle.id;
    } else {
      const { data: newArticle } = await client.models.Article.create({
        conceptKey: nodeConceptKey,
        content: '',
        compositeMapId,
        status: 'GENERATING',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any);
      articleId = (newArticle as any)?.id;
      if (!articleId) throw new Error('Failed to create article placeholder');
    }

    // 5. Post progress
    if (effectiveIsRefinement) {
      await onProgress?.(`Refining article for "${nodeLabel}"...`);
    } else {
      await onProgress?.(`Searching source files for "${nodeLabel}"...`);
    }

    // 6. Run file_search if vector store available.
    // We force the tool via `tool_choice` and include `file_search_call.results` so the
    // search results (chunks with filename + text) are returned inline.
    let sourceExcerpts = '';
    const searchCitations: SourceCitation[] = [];
    if (vectorStoreId) {
      const apiKey = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
      if (apiKey) {
        const openai = new OpenAI({ apiKey });
        const searchResponse = await openai.responses.create({
          model: ARTICLE_SEARCH_MODEL,
          input: `Find detailed information about "${nodeLabel}" (${nodeDescription}). Extract relevant passages, examples, and explanations from the source material and quote them.`,
          tools: [{
            type: 'file_search' as any,
            vector_store_ids: [vectorStoreId],
          }],
          tool_choice: { type: 'file_search' as any } as any,
          include: ['file_search_call.results' as any],
          max_output_tokens: 8000,
        });
        sourceExcerpts = searchResponse.output_text || '';

        // Diagnostic: dump the shape of the output so we can see exactly what's there.
        const outputDiagnostics = Array.isArray(searchResponse.output)
          ? searchResponse.output.map((item: any) => {
              const base: any = { type: item?.type };
              if (item?.type === 'file_search_call') {
                base.status = item?.status;
                base.queries = item?.queries;
                base.resultsCount = Array.isArray(item?.results) ? item.results.length : null;
                base.firstResultKeys = Array.isArray(item?.results) && item.results[0]
                  ? Object.keys(item.results[0])
                  : null;
              }
              if (item?.type === 'message' && Array.isArray(item?.content)) {
                base.contentTypes = item.content.map((c: any) => c?.type);
                base.annotationsCount = item.content.reduce(
                  (sum: number, c: any) => sum + (Array.isArray(c?.annotations) ? c.annotations.length : 0),
                  0,
                );
              }
              return base;
            })
          : 'not-array';
        console.log(
          '[generateAgenticArticleCore] file_search response output:',
          JSON.stringify(outputDiagnostics),
        );

        const addCitation = (fileName: string, quote: string) => {
          if (!quote || !fileName || fileName === 'unknown') return;
          const truncated = quote.length > 400 ? quote.slice(0, 400).trim() + '…' : quote;
          const isDuplicate =
            existingCitations.some((c) => c.fileName === fileName && c.quote === truncated) ||
            searchCitations.some((c) => c.fileName === fileName && c.quote === truncated);
          if (!isDuplicate) searchCitations.push({ fileName, quote: truncated });
        };

        if (Array.isArray(searchResponse.output)) {
          for (const item of searchResponse.output) {
            // Path 1: file_search_call.results (actual retrieved chunks — has `text`)
            if ((item as any).type === 'file_search_call') {
              const results = (item as any).results;
              if (Array.isArray(results)) {
                for (const result of results) {
                  addCitation(
                    (result?.filename || '').trim(),
                    (result?.text || '').trim(),
                  );
                }
              }
              continue;
            }
            // Path 2: message -> output_text -> annotations (file_citation entries the model cited)
            // No chunk text in annotations, but the filename is authoritative.
            if ((item as any).type === 'message' && Array.isArray((item as any).content)) {
              for (const contentPart of (item as any).content) {
                if (contentPart?.type !== 'output_text') continue;
                const annotations = contentPart?.annotations;
                if (!Array.isArray(annotations)) continue;
                for (const annotation of annotations) {
                  if (annotation?.type !== 'file_citation') continue;
                  const fileName: string = (annotation?.filename || '').trim();
                  if (!fileName) continue;
                  // Use the nearby text from the message as the quote.
                  const fullText: string = (contentPart?.text || '').trim();
                  const quote = fullText.slice(0, 400).trim();
                  addCitation(fileName, quote || fileName);
                }
              }
            }
          }
        }
        console.log(
          `[generateAgenticArticleCore] file_search extracted ${searchCitations.length} citations (sourceExcerpts length: ${sourceExcerpts.length})`,
        );
      }
    }

    const allCitations = [...existingCitations, ...searchCitations];

    // 7. Post writing progress
    if (!effectiveIsRefinement) {
      await onProgress?.(`Writing article for "${nodeLabel}"...`);
    }

    // 8. Get composite map name for context
    const { data: compositeMap } = await client.models.CompositeMap.get({ id: compositeMapId });
    const parentMapName = (compositeMap as any)?.name || '';

    // 9. Build prompt and generate article
    const prompt = effectiveIsRefinement
      ? buildRefinementPrompt(nodeLabel, nodeDescription, parentMapName, existingArticleContent, refinementInstructions!, sourceExcerpts, allCitations)
      : buildArticlePrompt(nodeLabel, nodeDescription, parentMapName, sourceExcerpts, allCitations);

    const apiKey = process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
    if (!apiKey) throw new Error('OpenAI API key not configured');
    const openai = new OpenAI({ apiKey });

    const articleResponse = await openai.responses.create({
      model: ARTICLE_WRITE_MODEL,
      input: prompt,
      max_output_tokens: 8000,
    });

    const articleHtml = articleResponse.output_text || '';
    if (!articleHtml) throw new Error('AI returned empty article');

    // 10. Filter citations to only those actually referenced in the article
    const { html: finalHtml, citations: finalCitations } =
      filterReferencedCitations(articleHtml, allCitations);

    // 11. Save Article (with referenced citations only)
    await client.models.Article.update({
      id: articleId,
      content: finalHtml,
      status: 'READY',
      sourceCitationsJson: finalCitations.length > 0 ? JSON.stringify(finalCitations) : undefined,
      updatedAt: new Date().toISOString(),
    } as any);

    // 12. Update Node.articleStatus → READY (citations live on Article now)
    await client.models.Node.update({ id: node.id, articleStatus: 'READY' } as any);

    return { success: true, articleId, nodeLabel };
  } catch (error: any) {
    console.error('[generateAgenticArticleCore] Error:', error);
    const message = error?.message || 'Unknown error';

    try {
      if (nodeId) {
        await client.models.Node.update({ id: nodeId, articleStatus: 'ERROR' } as any);
      }
    } catch { /* ignore cleanup errors */ }

    return { success: false, error: message };
  }
}
