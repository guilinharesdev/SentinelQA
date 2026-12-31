import { readFile, rm, stat } from 'node:fs/promises';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { ArtifactStorage } from '@prisma/client';
import { z } from 'zod';
import { screenshotPath } from './run-storage.js';

const uuid = z.string().uuid();
const maxBytes = 8 * 1024 * 1024;
const positionSchema = z.number().int().min(1).max(50);
const requestTimeoutMs = 10000;
type Address = { organizationId: string; runId: string; attemptId: string; position: number };
type Artifact = Address & { storage: ArtifactStorage };

export function artifactKey(address: Address) {
  return [
    'sentinel', 'runs', uuid.parse(address.organizationId), uuid.parse(address.runId),
    uuid.parse(address.attemptId), 'step-' + positionSchema.parse(address.position) + '.png',
  ].join('/');
}

function missing(error: unknown) {
  if (!(error instanceof Error)) return false;
  return error.name === 'NoSuchKey' || (error as NodeJS.ErrnoException).code === 'ENOENT';
}

export function createArtifactStore(env = process.env) {
  const bucket = env.ARTIFACT_S3_BUCKET?.trim();
  const retentionDays = z.coerce.number().int().min(1).max(365).parse(env.ARTIFACT_RETENTION_DAYS ?? 30);
  const endpoint = env.ARTIFACT_S3_ENDPOINT ? new URL(env.ARTIFACT_S3_ENDPOINT) : undefined;
  if (endpoint && (!['http:', 'https:'].includes(endpoint.protocol) ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      (env.NODE_ENV === 'production' && endpoint.protocol !== 'https:'))) {
    throw new Error('Invalid artifact storage endpoint');
  }
  if (env.ARTIFACT_S3_PATH_STYLE && !['true', 'false'].includes(env.ARTIFACT_S3_PATH_STYLE)) {
    throw new Error('ARTIFACT_S3_PATH_STYLE must be true or false');
  }
  const client = bucket ? new S3Client({
    region: env.ARTIFACT_S3_REGION ?? 'us-east-1',
    endpoint: endpoint?.href,
    forcePathStyle: env.ARTIFACT_S3_PATH_STYLE === 'true',
    maxAttempts: 2,
  }) : undefined;
  const storage: ArtifactStorage = bucket ? 'S3' : 'LOCAL';

  function s3() {
    if (!client || !bucket) throw new Error('S3 storage for saved evidence is unavailable');
    return { client, bucket };
  }

  return {
    storage,
    expiresAt: () => new Date(Date.now() + retentionDays * 86400000),
    async upload(address: Address, file: string) {
      const target = s3();
      if ((await stat(file)).size > maxBytes) throw new Error('Screenshot exceeds the artifact size limit');
      const body = await readFile(file);
      await target.client.send(new PutObjectCommand({
        Bucket: target.bucket, Key: artifactKey(address), Body: body,
        ContentType: 'image/png', CacheControl: 'private, no-store',
      }), { abortSignal: AbortSignal.timeout(requestTimeoutMs) });
    },
    async read(artifact: Artifact): Promise<Buffer | null> {
      try {
        if (artifact.storage === 'LOCAL') {
          const file = screenshotPath(artifact.runId, artifact.attemptId, artifact.position);
          if ((await stat(file)).size > maxBytes) throw new Error('Screenshot exceeds the artifact size limit');
          return await readFile(file);
        }
        const target = s3();
        const signal = AbortSignal.timeout(requestTimeoutMs);
        const item = await target.client.send(new GetObjectCommand({
          Bucket: target.bucket, Key: artifactKey(artifact),
        }), { abortSignal: signal });
        if (!item.Body || item.ContentLength === undefined || item.ContentLength > maxBytes) {
          if (item.Body && 'destroy' in item.Body) item.Body.destroy();
          throw new Error('Invalid screenshot response size');
        }
        return Buffer.from(await item.Body.transformToByteArray());
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    async remove(artifact: Artifact) {
      if (artifact.storage === 'LOCAL') {
        await rm(screenshotPath(artifact.runId, artifact.attemptId, artifact.position), { force: true });
        return;
      }
      const target = s3();
      await target.client.send(new DeleteObjectCommand({
        Bucket: target.bucket, Key: artifactKey(artifact),
      }), { abortSignal: AbortSignal.timeout(requestTimeoutMs) });
    },
    close() { client?.destroy(); },
  };
}

export type ArtifactStore = ReturnType<typeof createArtifactStore>;
