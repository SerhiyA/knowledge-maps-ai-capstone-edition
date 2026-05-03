import { env } from '$amplify/env/generate-all-articles';
import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import type { Schema } from '../../data/resource';
import { generateAgenticArticleCore } from '../_shared/utils/generateAgenticArticle';

const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
Amplify.configure(resourceConfig, libraryOptions);
const client = generateClient<Schema>();

async function writeMessage(
  sessionId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  agentName?: string,
) {
  const now = new Date().toISOString();
  await client.models.AgenticMessage.create({
    sessionId,
    role,
    content,
    agentName: agentName ?? null,
    isInterrupt: false,
    createdAt: now,
    updatedAt: now,
  });
}

export const handler = async (event: any): Promise<any> => {
  const { courseId, compositeMapId, mapId, sessionId, mode } = event.arguments;
  const concurrency = parseInt(process.env.BATCH_ARTICLE_CONCURRENCY || '3', 10);

  try {
    // 1. Fetch all nodes in the map via the mapId GSI.
    console.log(`[generate-all-articles] Fetching nodes for mapId=${mapId}, mode=${mode}`);
    const allNodes: any[] = [];
    let nextToken: string | null | undefined;
    do {
      const page: any = await client.models.Node.listNodeByMapId({ mapId }, { nextToken });
      allNodes.push(...(page.data ?? []));
      nextToken = page.nextToken;
    } while (nextToken);
    console.log(`[generate-all-articles] Found ${allNodes.length} total nodes in map`);

    // Log status breakdown
    const statusCounts: Record<string, number> = {};
    for (const node of allNodes) {
      const s = node.articleStatus || 'EMPTY';
      statusCounts[s] = (statusCounts[s] || 0) + 1;
    }
    console.log(`[generate-all-articles] Status breakdown:`, JSON.stringify(statusCounts));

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
    console.log(`[generate-all-articles] ${nodesToGenerate.length} nodes will be generated`);

    if (nodesToGenerate.length === 0) {
      const reason = allNodes.length === 0
        ? `No nodes found in map ${mapId}.`
        : `No articles to generate. Status breakdown: ${JSON.stringify(statusCounts)}. All nodes are READY or in GENERATING state.`;
      await writeMessage(sessionId, 'assistant', reason, 'BatchArticleGenerator');
      await writeMessage(sessionId, 'assistant', 'Batch complete: 0 succeeded, 0 failed.', 'BatchArticleGenerator');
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

      for (let j = 0; j < results.length; j++) {
        completed++;
        const node = batch[j];
        const result = results[j];
        if (result.status === 'fulfilled' && result.value.success) {
          succeeded++;
          await writeMessage(
            sessionId,
            'assistant',
            `[${completed}/${total}] ✓ ${node.label}`,
            'BatchArticleGenerator',
          );
        } else {
          failed++;
          const errorMessage = result.status === 'fulfilled'
            ? (result.value.error || 'Unknown error')
            : (result.reason?.message || String(result.reason));
          await writeMessage(
            sessionId,
            'assistant',
            `[${completed}/${total}] ✗ ${node.label}: ${errorMessage}`,
            'BatchArticleGenerator',
          );
        }
      }
    }

    await writeMessage(
      sessionId,
      'assistant',
      `Batch complete: ${succeeded} succeeded, ${failed} failed.`,
      'BatchArticleGenerator',
    );

    return JSON.stringify({ success: true, total, succeeded, failed });
  } catch (error: any) {
    console.error('[generate-all-articles] Error:', error);
    const message = error?.message || 'Unknown error';
    if (sessionId) {
      await writeMessage(
        sessionId,
        'system',
        `Batch article generation failed: ${message}`,
        'BatchArticleGenerator',
      ).catch(() => {});
    }
    return JSON.stringify({ success: false, error: message });
  }
};
