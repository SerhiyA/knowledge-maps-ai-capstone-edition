import { writeMessage } from '../../_shared/utils/agenticMessages';

/**
 * Emit early progress messages so the chat shows steady activity during the slow
 * pre-IntentRefiner stages — Lambda warmup, session setup, and (with files) vector
 * store ingestion which can run 10–30s. Without this, users see only their own
 * optimistic message until IntentRefiner finally writes "Analyzing your request...".
 *
 * Messages are written sequentially so they arrive at the client in this order:
 *   1. "Starting analysis..." — confirms the request reached the worker.
 *   2. "Indexing your sources..." — only when files are attached; ingestion is the
 *      dominant wait in that path.
 */
export async function writeStartupProgress(
  sessionId: string,
  opts: { hasAssets: boolean },
): Promise<void> {
  await writeMessage(sessionId, 'assistant', 'Starting analysis...', 'Pipeline');
  if (opts.hasAssets) {
    await writeMessage(
      sessionId,
      'assistant',
      'Indexing your sources... this usually takes 10–30s.',
      'Pipeline',
    );
  }
}
