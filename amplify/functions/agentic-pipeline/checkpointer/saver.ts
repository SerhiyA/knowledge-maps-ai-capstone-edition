import {
  BaseCheckpointSaver,
  type Checkpoint,
  type CheckpointListOptions,
  type CheckpointTuple,
  type CheckpointMetadata,
} from '@langchain/langgraph-checkpoint';
import type { RunnableConfig } from '@langchain/core/runnables';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  GetCommand,
  BatchWriteCommand,
} from '@aws-sdk/lib-dynamodb';

// ─── DDB row shapes ────────────────────────────────────────────────────────

/** Row written by `put`: a serialized checkpoint plus its metadata. */
interface CheckpointRow {
  pk: string;
  sk: string;
  checkpointId: string;
  parentCheckpointId: string | null;
  /** JSON-stringified `Checkpoint` from langgraph-checkpoint. */
  checkpoint: string;
  /** JSON-stringified `CheckpointMetadata` from langgraph-checkpoint. */
  metadata: string;
}

/** Row written by `putWrites`: a single channel-write tied to a task. */
interface WriteRow {
  pk: string;
  sk: string;
  taskId: string;
  channel: string;
  value: unknown;
}

type PendingWrite = [string, string, unknown];

// ─── Module-scope DDB client (warm-start reuse) ────────────────────────────

let memoizedDocClient: DynamoDBDocumentClient | null = null;

function getDocClient(): DynamoDBDocumentClient {
  if (memoizedDocClient) return memoizedDocClient;
  const dynamo = new DynamoDBClient({ region: process.env.AWS_REGION });
  memoizedDocClient = DynamoDBDocumentClient.from(dynamo);
  return memoizedDocClient;
}

// ─── Saver ─────────────────────────────────────────────────────────────────

export class DynamoDBSaver extends BaseCheckpointSaver {
  private readonly client: DynamoDBDocumentClient;
  private readonly tableName: string;

  constructor(tableName: string) {
    super();
    this.client = getDocClient();
    this.tableName = tableName;
  }

  async getTuple(config: RunnableConfig): Promise<CheckpointTuple | undefined> {
    const threadId = config.configurable?.thread_id;
    const checkpointNs = config.configurable?.checkpoint_ns ?? '';
    const checkpointId = config.configurable?.checkpoint_id;
    if (!threadId) return undefined;

    const item = checkpointId
      ? await this.getCheckpointById(threadId, checkpointNs, checkpointId)
      : await this.getLatestCheckpoint(threadId, checkpointNs);
    if (!item) return undefined;

    const pendingWrites = await this.fetchPendingWrites(threadId, item.checkpointId);

    return {
      config: {
        configurable: { thread_id: threadId, checkpoint_ns: checkpointNs, checkpoint_id: item.checkpointId },
      },
      checkpoint: JSON.parse(item.checkpoint) as Checkpoint,
      metadata: JSON.parse(item.metadata) as CheckpointMetadata,
      pendingWrites,
      parentConfig: item.parentCheckpointId
        ? { configurable: { thread_id: threadId, checkpoint_ns: checkpointNs, checkpoint_id: item.parentCheckpointId } }
        : undefined,
    };
  }

  async put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
  ): Promise<RunnableConfig> {
    const threadId = config.configurable?.thread_id;
    const checkpointNs = config.configurable?.checkpoint_ns ?? '';
    const parentCheckpointId = config.configurable?.checkpoint_id;
    const checkpointId = checkpoint.id;

    const row: CheckpointRow = {
      pk: threadId,
      sk: `checkpoint#${checkpointNs}#${checkpointId}`,
      checkpointId,
      parentCheckpointId: parentCheckpointId || null,
      checkpoint: JSON.stringify(checkpoint),
      metadata: JSON.stringify(metadata),
    };

    await this.client.send(new PutCommand({ TableName: this.tableName, Item: row }));

    return {
      configurable: { thread_id: threadId, checkpoint_ns: checkpointNs, checkpoint_id: checkpointId },
    };
  }

  async putWrites(
    config: RunnableConfig,
    writes: [string, unknown][],
    taskId: string,
  ): Promise<void> {
    const threadId = config.configurable?.thread_id;
    const checkpointId = config.configurable?.checkpoint_id;
    if (!writes.length) return;

    for (let i = 0; i < writes.length; i += 25) {
      const batch = writes.slice(i, i + 25);
      const requests = batch.map(([channel, value], idx) => {
        const row: WriteRow = {
          pk: threadId,
          sk: `write#${checkpointId}#${taskId}#${idx}`,
          taskId,
          channel,
          value,
        };
        return { PutRequest: { Item: row } };
      });
      await this.client.send(new BatchWriteCommand({
        RequestItems: { [this.tableName]: requests },
      }));
    }
  }

  async *list(
    config: RunnableConfig,
    options?: CheckpointListOptions,
  ): AsyncGenerator<CheckpointTuple> {
    const threadId = config.configurable?.thread_id;
    const checkpointNs = config.configurable?.checkpoint_ns ?? '';
    const limit = options?.limit;

    let lastKey: Record<string, unknown> | undefined;
    let count = 0;

    do {
      const result = await this.client.send(new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':pk': threadId, ':prefix': `checkpoint#${checkpointNs}#` },
        ScanIndexForward: false,
        ExclusiveStartKey: lastKey,
      }));

      const items = (result.Items || []) as CheckpointRow[];
      for (const item of items) {
        if (limit && count >= limit) return;

        yield {
          config: {
            configurable: { thread_id: threadId, checkpoint_ns: checkpointNs, checkpoint_id: item.checkpointId },
          },
          checkpoint: JSON.parse(item.checkpoint) as Checkpoint,
          metadata: JSON.parse(item.metadata) as CheckpointMetadata,
          parentConfig: item.parentCheckpointId
            ? { configurable: { thread_id: threadId, checkpoint_ns: checkpointNs, checkpoint_id: item.parentCheckpointId } }
            : undefined,
        };
        count++;
      }

      lastKey = result.LastEvaluatedKey;
    } while (lastKey);
  }

  async deleteThread(threadId: string): Promise<void> {
    let lastKey: Record<string, unknown> | undefined;
    do {
      const result = await this.client.send(new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': threadId },
        ExclusiveStartKey: lastKey,
      }));

      const items = result.Items || [];
      for (let i = 0; i < items.length; i += 25) {
        const batch = items.slice(i, i + 25);
        await this.client.send(new BatchWriteCommand({
          RequestItems: {
            [this.tableName]: batch.map((item) => ({
              DeleteRequest: { Key: { pk: item.pk, sk: item.sk } },
            })),
          },
        }));
      }

      lastKey = result.LastEvaluatedKey;
    } while (lastKey);
  }

  getNextVersion(current: number | undefined): number {
    return current === undefined ? 1 : current + 1;
  }

  // ─── Private query helpers ───────────────────────────────────────────────

  private async getCheckpointById(
    threadId: string,
    checkpointNs: string,
    checkpointId: string,
  ): Promise<CheckpointRow | undefined> {
    const result = await this.client.send(new GetCommand({
      TableName: this.tableName,
      Key: { pk: threadId, sk: `checkpoint#${checkpointNs}#${checkpointId}` },
    }));
    return result.Item as CheckpointRow | undefined;
  }

  private async getLatestCheckpoint(
    threadId: string,
    checkpointNs: string,
  ): Promise<CheckpointRow | undefined> {
    const result = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
      ExpressionAttributeValues: { ':pk': threadId, ':prefix': `checkpoint#${checkpointNs}#` },
      ScanIndexForward: false,
      Limit: 1,
    }));
    return result.Items?.[0] as CheckpointRow | undefined;
  }

  private async fetchPendingWrites(threadId: string, checkpointId: string): Promise<PendingWrite[]> {
    const result = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
      ExpressionAttributeValues: { ':pk': threadId, ':prefix': `write#${checkpointId}#` },
    }));
    const items = (result.Items || []) as WriteRow[];
    return items.map((w): PendingWrite => [w.taskId, w.channel, w.value]);
  }
}
