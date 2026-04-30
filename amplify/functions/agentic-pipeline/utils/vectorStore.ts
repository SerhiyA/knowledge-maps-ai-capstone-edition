import { env } from '$amplify/env/agentic-pipeline';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../data/resource';
import { requireAgenticOpenAiClient } from './aiClient';

const client = generateClient<Schema>();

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
  },
): Promise<VectorStoreResolution> {
  if (opts.assetPaths.length > 0) {
    const fileUrls = await presignAssetPaths(opts.assetPaths);
    const id = await createVectorStoreFromUrls(fileUrls, opts.sessionId);
    console.log(`[agentic-pipeline] Vector store created: ${id}`);

    if (opts.courseId) {
      await client.models.Course.update({
        id: opts.courseId,
        vectorStoreId: id,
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
    const { data: compositeMap } = await client.models.CompositeMap.get({ id: compositeMapId });
    if (!compositeMap) return null;

    const courseId = (compositeMap as any).courseId;
    if (!courseId) return null;

    const { data: course } = await client.models.Course.get({ id: courseId });
    const vectorStoreId = (course as any)?.vectorStoreId ?? null;

    if (vectorStoreId) {
      console.log(`[agentic-pipeline] Reusing Course vector store: ${vectorStoreId}`);
    }

    return vectorStoreId;
  } catch (e) {
    console.warn('[agentic-pipeline] Failed to look up Course vector store:', e);
    return null;
  }
}

export async function createVectorStoreFromUrls(
  fileUrls: string[],
  sessionId: string,
): Promise<string> {
  const openai = requireAgenticOpenAiClient();

  const vectorStore = await openai.vectorStores.create({
    name: `agentic-session-${sessionId}`,
  });

  for (const url of fileUrls) {
    const response = await fetch(url);
    const blob = await response.blob();
    const urlPath = new URL(url).pathname;
    const filename = urlPath.split('/').pop() || 'document.pdf';

    const file = await openai.files.create({
      file: new File([blob], filename),
      purpose: 'assistants',
    });

    await openai.vectorStores.files.create(vectorStore.id, {
      file_id: file.id,
    });
  }

  let status = 'in_progress';
  while (status === 'in_progress') {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const store = await openai.vectorStores.retrieve(vectorStore.id);
    status = store.status;
  }

  return vectorStore.id;
}

export async function deleteVectorStore(vectorStoreId: string): Promise<void> {
  const openai = requireAgenticOpenAiClient();

  const files = await openai.vectorStores.files.list(vectorStoreId);
  for await (const file of files) {
    await openai.files.delete(file.id).catch(() => {});
  }

  await openai.vectorStores.delete(vectorStoreId).catch(() => {});
}
