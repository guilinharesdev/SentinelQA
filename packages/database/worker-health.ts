import type { PrismaClient } from '@prisma/client';

const service = 'browser-runner';
export const heartbeatIntervalMs = 5000;
const staleAfterSeconds = 30;

export async function recordWorkerHeartbeat(database: PrismaClient) {
  await database.$executeRaw`
    INSERT INTO "WorkerHeartbeat" ("service", "observedAt")
    VALUES (${service}, clock_timestamp() AT TIME ZONE 'UTC')
    ON CONFLICT ("service") DO UPDATE
    SET "observedAt" = GREATEST("WorkerHeartbeat"."observedAt", EXCLUDED."observedAt")
  `;
}

export async function workerIsReady(database: PrismaClient) {
  const rows = await database.$queryRaw<{ ready: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "WorkerHeartbeat"
      WHERE "service" = ${service}
        AND "observedAt" > (clock_timestamp() AT TIME ZONE 'UTC') - ${staleAfterSeconds} * INTERVAL '1 second'
    ) AS ready
  `;
  return rows[0]?.ready === true;
}
