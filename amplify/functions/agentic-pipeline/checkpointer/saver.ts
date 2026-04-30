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

export class DynamoDBSaver extends BaseCheckpointSaver {
  private client: DynamoDBDocumentClient;
  private tableName: string;

  constructor(tableName: string, region?: string) {
    super();
    const dynamoClient = new DynamoDBClient({ region: region || process.env.AWS_REGION });
    this.client = DynamoDBDocumentClient.from(dynamoClient);
    this.tableName = tableName;
  }

  async getTuple(config: RunnableConfig): Promise<CheckpointTuple | undefined> {
    const threadId = config.configurable?.thread_id;
    const checkpointNs = config.configurable?.checkpoint_ns ?? '';
    const checkpointId = config.configurable?.checkpoint_id;

    if (!threadId) return undefined;

    let item: Record<string, any> | undefined;

    if (checkpointId) {
      const result = await this.client.send(new GetCommand({
        TableName: this.tableName,
        Key: { pk: threadId, sk: `checkpoint#${checkpointNs}#${checkpointId}` },
      }));
      item = result.Item;
    } else {
      const result = await this.client.send(new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':pk': threadId, ':prefix': `checkpoint#${checkpointNs}#` },
        ScanIndexForward: false,
        Limit: 1,
      }));
      item = result.Items?.[0];
    }

    if (!item) return undefined;

    const writesResult = await this.client.send(new QueryCommand({
      TableName: this.tableName,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
      ExpressionAttributeValues: { ':pk': threadId, ':prefix': `write#${item.checkpointId}#` },
    }));

    const pendingWrites = (writesResult.Items || []).map((w: any) => [
      w.taskId, w.channel, w.value,
    ] as [string, string, unknown]);

    const checkpoint = JSON.parse(item.checkpoint) as Checkpoint;
    const metadata = JSON.parse(item.metadata) as CheckpointMetadata;

    return {
      config: {
        configurable: { thread_id: threadId, checkpoint_ns: checkpointNs, checkpoint_id: item.checkpointId },
      },
      checkpoint,
      metadata,
      pendingWrites: pendingWrites as any,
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

    await this.client.send(new PutCommand({
      TableName: this.tableName,
      Item: {
        pk: threadId,
        sk: `checkpoint#${checkpointNs}#${checkpointId}`,
        checkpointId,
        parentCheckpointId: parentCheckpointId || null,
        checkpoint: JSON.stringify(checkpoint),
        metadata: JSON.stringify(metadata),
      },
    }));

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
      await this.client.send(new BatchWriteCommand({
        RequestItems: {
          [this.tableName]: batch.map(([channel, value], idx) => ({
            PutRequest: {
              Item: {
                pk: threadId,
                sk: `write#${checkpointId}#${taskId}#${idx}`,
                taskId,
                channel,
                value,
              },
            },
          })),
        },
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

    let lastKey: Record<string, any> | undefined;
    let count = 0;

    do {
      const result = await this.client.send(new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':pk': threadId, ':prefix': `checkpoint#${checkpointNs}#` },
        ScanIndexForward: false,
        ExclusiveStartKey: lastKey,
      }));

      for (const item of result.Items || []) {
        if (limit && count >= limit) return;

        const checkpoint = JSON.parse(item.checkpoint) as Checkpoint;
        const metadata = JSON.parse(item.metadata) as CheckpointMetadata;

        yield {
          config: {
            configurable: { thread_id: threadId, checkpoint_ns: checkpointNs, checkpoint_id: item.checkpointId },
          },
          checkpoint,
          metadata,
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
    let lastKey: Record<string, any> | undefined;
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
            [this.tableName]: batch.map((item: any) => ({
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
}
