import './bootstrap';
import { getAmplifyDataClient } from '../_shared/amplifyData';
import { updateSessionStatus, writeMessage } from '../_shared/utils/agenticMessages';
import { generateAgenticArticleCore } from '../_shared/utils/generateAgenticArticle';
import { log } from '../_utils/logger';

export const handler = async (event: any): Promise<any> => {
  const { courseId, compositeMapId, mapId, sessionId, mode } = event.arguments;
  const concurrency = parseInt(process.env.BATCH_ARTICLE_CONCURRENCY || '3', 10);
  const client = getAmplifyDataClient();

  try {
    // 1. Fetch all nodes in the map via the mapId GSI.
    log.info(`[generate-all-articles] Fetching nodes for mapId=${mapId}, mode=${mode}`);
    const allNodes: any[] = [];
    let nextToken: string | null | undefined;
    do {
      const page: any = await client.models.Node.listNodeByMapId({ mapId }, { nextToken });
      allNodes.push(...(page.data ?? []));
      nextToken = page.nextToken;
    } while (nextToken);
    log.info(`[generate-all-articles] Found ${allNodes.length} total nodes in map`);

    // Log status breakdown
    const statusCounts: Record<string, number> = {};
    for (const node of allNodes) {
      const s = node.articleStatus || 'EMPTY';
      statusCounts[s] = (statusCounts[s] || 0) + 1;
    }
    log.info(`[generate-all-articles] Status breakdown:`, JSON.stringify(statusCounts));

    // 2. Filter by mode
    const nodesToGenerate = allNodes.filter((node) => {
      const status = node.articleStatus || 'EMPTY';
      if (status === 'GENERATING') return false; // Always skip in-progress
      if (mode === 'skip') {
        return status === 'EMPTY' || status === 'ERROR';
      }
      // mode === 'overwrite': include EMPTY, ERROR, READY
      return true;
    });
    log.info(`[generate-all-articles] ${nodesToGenerate.length} nodes will be generated`);

    if (nodesToGenerate.length === 0) {
      const reason = allNodes.length === 0
        ? `No nodes found in map ${mapId}.`
        : `No articles to generate. Status breakdown: ${JSON.stringify(statusCounts)}. All nodes are READY or in GENERATING state.`;
      await writeMessage(sessionId, 'assistant', reason, 'BatchArticleGenerator');
      await writeMessage(sessionId, 'assistant', 'Batch complete: 0 succeeded, 0 failed.', 'BatchArticleGenerator');
      if (sessionId) await updateSessionStatus(sessionId, 'COMPLETED').catch(() => {});
      return JSON.stringify({ success: true, total: 0, succeeded: 0, failed: 0 });
    }

    await writeMessage(
      sessionId,
      'assistant',
      `Generating articles for ${nodesToGenerate.length} ${nodesToGenerate.length === 1 ? 'node' : 'nodes'} (${concurrency} parallel)...`,
      'BatchArticleGenerator',
    );

    // 3. Process in batches of `concurrency`
    let succeeded = 0;
    let failed = 0;
    let completed = 0;
    const total = nodesToGenerate.length;

    for (let i = 0; i < nodesToGenerate.length; i += concurrency) {
      const batch = nodesToGenerate.slice(i, i + concurrency);
      const results = await Promise.allSettled(
        batch.map((node) =>
          generateAgenticArticleCore({
            courseId,
            compositeMapId,
            nodeId: node.id,
            nodeConceptKey: node.conceptKey,
            sessionId,
            client,
          }),
        ),
      );

      // Compose status lines first (sequentially, so the `[i/N]` indices stay in
      // batch order), then dispatch all writeMessage calls in parallel.
      const statusLines = results.map((result, j) => {
        completed++;
        const node = batch[j];
        if (result.status === 'fulfilled' && result.value.success) {
          succeeded++;
          return `[${completed}/${total}] ✓ ${node.label}`;
        }
        failed++;
        const errorMessage = result.status === 'fulfilled'
          ? (result.value.error || 'Unknown error')
          : (result.reason?.message || String(result.reason));
        return `[${completed}/${total}] ✗ ${node.label}: ${errorMessage}`;
      });
      await Promise.all(
        statusLines.map((line) => writeMessage(sessionId, 'assistant', line, 'BatchArticleGenerator')),
      );
    }

    await writeMessage(
      sessionId,
      'assistant',
      `Batch complete: ${succeeded} succeeded, ${failed} failed.`,
      'BatchArticleGenerator',
    );

    if (sessionId) await updateSessionStatus(sessionId, 'COMPLETED').catch(() => {});
    return JSON.stringify({ success: true, total, succeeded, failed });
  } catch (error: any) {
    log.error('[generate-all-articles] Error:', error);
    const message = error?.message || 'Unknown error';
    if (sessionId) {
      await writeMessage(
        sessionId,
        'system',
        `Batch article generation failed: ${message}`,
        'BatchArticleGenerator',
      ).catch(() => {});
      await updateSessionStatus(sessionId, 'ERROR', { statusMessage: message }).catch(() => {});
    }
    return JSON.stringify({ success: false, error: message });
  }
};
