import { createHash, timingSafeEqual } from 'node:crypto';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { workerIsReady } from '../../packages/database/worker-health.js';

export async function operationalSnapshot(database: PrismaClient, authorization?: string) {
  const token = process.env.OPERATIONS_METRICS_TOKEN;
  const bearer = authorization?.match(/^Bearer ([\x21-\x7e]{32,512})$/i)?.[1];
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!token || !/^[\x21-\x7e]{32,512}$/.test(token) || !bearer ||
      !timingSafeEqual(digest(token), digest(bearer))) {
    throw new NotFoundException();
  }

  try {
    const [ready, rows] = await Promise.all([
      workerIsReady(database),
      database.$queryRaw<{ status: 'QUEUED' | 'RUNNING'; count: number; oldestSeconds: number }[]>`
        SELECT status, COUNT(*)::integer AS count,
          GREATEST(0, FLOOR(EXTRACT(EPOCH FROM
            ((statement_timestamp() AT TIME ZONE 'UTC') -
              MIN(CASE WHEN status = 'RUNNING' THEN COALESCE("startedAt", "createdAt")
                ELSE "createdAt" END)))))::double precision AS "oldestSeconds"
        FROM "TestRun"
        WHERE status IN ('QUEUED', 'RUNNING')
        GROUP BY status
      `,
    ]);
    const queued = rows.find((row) => row.status === 'QUEUED');
    const running = rows.find((row) => row.status === 'RUNNING');
    return {
      workerReady: ready,
      runs: {
        queued: queued?.count ?? 0,
        oldestQueuedSeconds: queued?.oldestSeconds ?? null,
        running: running?.count ?? 0,
        oldestRunningSeconds: running?.oldestSeconds ?? null,
      },
    };
  } catch {
    throw new ServiceUnavailableException({ status: 'degraded', code: 'DATABASE_UNAVAILABLE' });
  }
}
