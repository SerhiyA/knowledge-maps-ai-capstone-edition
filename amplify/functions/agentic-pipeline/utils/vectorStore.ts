import { env } from '$amplify/env/agentic-pipeline';
import { getAmplifyDataClient } from '../../_shared/amplifyData';
import { getVectorStoreService, type RagMode } from '../../_services/vectorStore';
import { log } from '../../_utils/logger';

export type VectorStoreResolution =
  | { kind: 'created'; id: string }
  | { kind: 'reused'; id: string }
  | { kind: 'none' };

export async function resolveVectorStore(
  opts: {
    sessionId: string;
    assetPaths: string[];
    courseId?: string;
    compositeMapId?: string;
    ragMode?: RagMode;
  },
): Promise<VectorStoreResolution> {
  if (opts.assetPaths.length > 0) {
    const fileUrls = await presignAssetPaths(opts.assetPaths);
    const id = await getVectorStoreService(opts.ragMode ?? 'VECTOR').createStore({
      name: `agentic-session-${opts.sessionId}`,
      fileUrls,
    });
    log.info(`[agentic-pipeline] Vector store created: ${id}`);

    if (opts.courseId) {
      await getAmplifyDataClient().models.Course.update({
        id: opts.courseId,
        vectorStoreId: id,
        ragMode: opts.ragMode ?? 'VECTOR',
        updatedAt: new Date().toISOString(),
      } as any);
    }

    return { kind: 'created', id };
  }

  if (opts.compositeMapId) {
    const id = await lookupCourseVectorStore(opts.compositeMapId);
    if (id) return { kind: 'reused', id };
  }

  return { kind: 'none' };
}

async function presignAssetPaths(assetPaths: string[]): Promise<string[]> {
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
  const s3Client = new S3Client({});

  return Promise.all(
    assetPaths.map(async (path) => {
      const command = new GetObjectCommand({
        Bucket: env.COURSE_ASSETS_BUCKET_NAME,
        Key: path,
      });
      return getSignedUrl(s3Client, command, { expiresIn: 3600 });
    }),
  );
}

async function lookupCourseVectorStore(compositeMapId: string): Promise<string | null> {
  try {
    const client = getAmplifyDataClient();
    const { data: compositeMap } = await client.models.CompositeMap.get({ id: compositeMapId });
    if (!compositeMap) return null;

    const courseId = (compositeMap as any).courseId;
    if (!courseId) return null;

    const { data: course } = await client.models.Course.get({ id: courseId });
    const vectorStoreId = (course as any)?.vectorStoreId ?? null;

    if (vectorStoreId) {
      log.info(`[agentic-pipeline] Reusing Course vector store: ${vectorStoreId}`);
    }

    return vectorStoreId;
  } catch (e) {
    log.warn('[agentic-pipeline] Failed to look up Course vector store:', e);
    return null;
  }
}

export async function deleteVectorStore(vectorStoreId: string): Promise<void> {
  await getVectorStoreService().deleteStore(vectorStoreId);
}
