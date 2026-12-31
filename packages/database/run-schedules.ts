import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient, type RunCadence } from '@prisma/client';
import { admitRun, type loadExecutionLimits } from './run-admission.js';

const intervalMs: Record<RunCadence, number> = {
  HOURLY: 3600000,
  DAILY: 86400000,
  WEEKLY: 604800000,
};

export function nextOccurrence(anchor: Date, cadence: RunCadence, after: Date) {
  const interval = intervalMs[cadence];
  const passed = Math.max(0, Math.floor((after.getTime() - anchor.getTime()) / interval) + 1);
  return new Date(anchor.getTime() + passed * interval);
}

export async function dispatchDueSchedules(
  database: PrismaClient, limits: ReturnType<typeof loadExecutionLimits>, now = new Date(),
) {
  const candidates = await database.runSchedule.findMany({
    where: { enabled: true, nextAt: { lte: now } },
    orderBy: [{ nextAt: 'asc' }, { id: 'asc' }],
    take: 25, select: { id: true },
  });
  for (const { id } of candidates) {
    await database.$transaction(async (transaction) => {
      const locked = await transaction.$queryRaw<{ id: string }[]>`
        SELECT id FROM "RunSchedule"
        WHERE id = ${id}::uuid AND enabled = true AND "nextAt" <= ${now.toISOString()}::timestamp
        FOR UPDATE SKIP LOCKED
      `;
      if (!locked.length) return;
      const schedule = await transaction.runSchedule.findUniqueOrThrow({ where: { id } });
      const { organizationId, testVersionId } = schedule;
      const admission = await admitRun(transaction, { organizationId, testVersionId, requestKey: randomUUID() }, limits);
      if (admission.outcome === 'CONFLICT') throw new Error('Unexpected scheduled request key conflict');
      await transaction.runSchedule.update({
        where: { id },
        data: {
          lastDueAt: schedule.nextAt,
          lastOutcome: admission.outcome,
          lastRunId: admission.outcome === 'QUEUED' ? admission.run.id : undefined,
          nextAt: nextOccurrence(schedule.nextAt, schedule.cadence, now),
          enabled: admission.outcome !== 'INACTIVE_PROJECT',
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
