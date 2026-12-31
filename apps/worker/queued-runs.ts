import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Prisma, type PrismaClient, type TestRunStatus } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import { z } from 'zod';
import { runFixture } from '../../packages/test-engine/index.js';
import { createArtifactStore, type ArtifactStore } from '../../packages/shared/artifact-store.js';
import { heartbeatIntervalMs, recordWorkerHeartbeat } from '../../packages/database/worker-health.js';
import { publishRunResult } from '../../packages/database/run-notifications.js';
import { loadExecutionLimits } from '../../packages/database/run-admission.js';
import { dispatchDueSchedules } from '../../packages/database/run-schedules.js';
import { runDirectory } from '../../packages/shared/run-storage.js';

const pending: TestRunStatus[] = ['QUEUED', 'RUNNING'];
const queueName = 'sentinel-fixture-runs';
const terminalStatus = {
  passed: 'PASSED',
  failed: 'FAILED',
  'timed-out': 'TIMED_OUT',
  'infrastructure-error': 'INFRASTRUCTURE_ERROR',
} as const;

function redisOptions(value: string) {
  const url = new URL(value);
  if (!['redis:', 'rediss:'].includes(url.protocol) || !url.hostname ||
      !/^\/(\d*)$/.test(url.pathname || '/') || url.search || url.hash) {
    throw new Error('REDIS_URL must be a Redis connection URL');
  }
  return {
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: Number(url.pathname.slice(1) || 0),
    tls: url.protocol === 'rediss:' ? {} : undefined,
  };
}

async function execute(database: PrismaClient, store: ArtifactStore, rawId: string | undefined) {
  const id = z.string().uuid().parse(rawId);
  const attemptId = randomUUID();
  const claimed = await database.testRun.updateMany({
    where: { id, status: { in: pending } },
    data: { status: 'RUNNING', attemptId, startedAt: new Date(), managedArtifacts: true },
  });
  if (claimed.count === 0) return;

  const { organizationId, testVersionId, testVersion } = await database.testRun.findUniqueOrThrow({
    where: { id }, select: { organizationId: true, testVersionId: true, testVersion: { select: { definition: true } } },
  });
  const output = store.storage === 'S3'
    ? await mkdtemp(join(tmpdir(), 'sentinel-screenshots-'))
    : runDirectory(id, attemptId);
  if (store.storage === 'LOCAL') await mkdir(output, { recursive: true, mode: 0o700 });
  let preserveLocal = false;
  try {
    const result = await runFixture(testVersion.definition, output);
    const captures = result.steps.flatMap(({ position, screenshot }) =>
      screenshot ? [{ position, screenshot }] : []);
    if (captures.length) {
      const expiresAt = store.expiresAt();
      // Keep the manifest even if the worker stops before publishing its report.
      preserveLocal = store.storage === 'LOCAL';
      await database.executionArtifact.createMany({
        data: captures.map(({ position }) => ({
          organizationId, runId: id, attemptId, position, expiresAt, storage: store.storage,
        })),
      });
      if (store.storage === 'S3') {
        for (const { position, screenshot } of captures) {
          await store.upload({ organizationId, runId: id, attemptId, position }, join(output, screenshot));
        }
      }
    }
    const { error, ...evidence } = result;
    const report: Prisma.InputJsonValue = JSON.parse(JSON.stringify({
      ...evidence,
      error: error ? 'Browser execution could not complete' : undefined,
    }));
    await publishRunResult(database, { id, organizationId, testVersionId, attemptId }, terminalStatus[result.status], report);
  } finally {
    if (!preserveLocal) await rm(output, { recursive: true, force: true });
  }
}

export async function startRunWorker(database: PrismaClient, redisUrl: string) {
  const connection = redisOptions(redisUrl);
  const store = createArtifactStore();
  const limits = loadExecutionLimits();
  const queue = new Queue(queueName, {
    connection: { ...connection, maxRetriesPerRequest: 1, commandTimeout: 3000 },
    defaultJobOptions: {
      attempts: 3, backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: { age: 86400 }, removeOnFail: { age: 86400 },
    },
  });
  const worker = new Worker(queueName, (job) => execute(database, store, job.id), {
    connection: { ...connection, maxRetriesPerRequest: null },
    concurrency: 1,
    autorun: false,
  });
  queue.on('error', (error) => console.error('Queue connection error', error.message));
  worker.on('error', (error) => console.error('Run worker error', error.message));

  let stopping = false;
  let timer: ReturnType<typeof setTimeout>;
  async function dispatch() {
    let after: string | undefined;
    while (!stopping) {
      const runs: { id: string }[] = await database.testRun.findMany({
        where: { status: { in: pending }, id: after ? { gt: after } : undefined },
        select: { id: true }, orderBy: { id: 'asc' }, take: 100,
      });
      for (const { id } of runs) {
        if (stopping) return;
        const job = await queue.getJob(id);
        if (!job) {
          await queue.add('execute', {}, { jobId: id });
          continue;
        }
        const state = await job.getState();
        if (state === 'failed' || state === 'completed') {
          await database.testRun.updateMany({
            where: { id, status: { in: pending } },
            data: {
              status: 'INFRASTRUCTURE_ERROR', finishedAt: new Date(), attemptId: null,
              report: { error: 'Queue job ended without a stored execution result' },
            },
          });
        }
      }
      if (runs.length < 100) return;
      after = runs[runs.length - 1].id;
    }
  }
  let retentionTimer: ReturnType<typeof setTimeout>;
  let retention: Promise<void>;
  function sweep() {
    retention = expireArtifacts(database, store)
      .catch(() => console.error('Artifact retention sweep failed'))
      .finally(() => {
        if (!stopping) retentionTimer = setTimeout(sweep, 60_000);
      });
  }

  let nextScheduleCheck = 0;
  let active: Promise<void>;
  async function dispatchCycle() {
    const due = Date.now() >= nextScheduleCheck;
    if (due) nextScheduleCheck = Date.now() + heartbeatIntervalMs;
    const results = await Promise.allSettled([
      dispatch(),
      due ? dispatchDueSchedules(database, limits) : undefined,
    ]);
    if (results[0].status === 'rejected') console.error('Run dispatch failed', results[0].reason);
    if (results[1].status === 'rejected') console.error('Schedule dispatch failed', results[1].reason);
    if (due && !stopping && worker.isRunning() && results.every((result) => result.status === 'fulfilled')) {
      await queue.getJobCounts('waiting');
      await recordWorkerHeartbeat(database);
    }
  }
  function schedule() {
    active = dispatchCycle()
      .catch(() => console.error('Worker readiness check failed'))
      .finally(() => {
        if (!stopping) timer = setTimeout(schedule, 1000);
      });
  }
  const consumption = worker.run().catch((error: unknown) => {
    if (!stopping) console.error('Run processing stopped', (error as Error).message);
  });
  schedule();
  sweep();

  return async () => {
    stopping = true;
    clearTimeout(timer);
    clearTimeout(retentionTimer);
    try {
      await Promise.all([active, retention]);
      await worker.close();
      await consumption;
    } finally {
      try { await queue.close(); } finally { store.close(); }
    }
  };
}

export async function expireArtifacts(database: PrismaClient, store: ArtifactStore, now = new Date()) {
  const expired = await database.executionArtifact.findMany({
    where: {
      expiresAt: { lte: now }, deletedAt: null,
      OR: [{ retryAfter: null }, { retryAfter: { lte: now } }],
    },
    orderBy: { expiresAt: 'asc' },
    take: 50,
  });
  // Deletion is idempotent if multiple workers sweep the same expired rows.
  for (let index = 0; index < expired.length; index += 5) {
    const results = await Promise.allSettled(expired.slice(index, index + 5).map(async (artifact) => {
      const { organizationId, runId, attemptId, position } = artifact;
      const where = { organizationId, runId, attemptId, position, deletedAt: null };
      try {
        await store.remove(artifact);
      } catch (error) {
        await database.executionArtifact.updateMany({
          where, data: { retryAfter: new Date(now.getTime() + 5 * 60_000) },
        });
        throw error;
      }
      await database.executionArtifact.updateMany({ where, data: { deletedAt: now } });
    }));
    if (results.some((result) => result.status === 'rejected')) {
      console.error('Some expired artifacts could not be removed and will be retried');
    }
  }
}
