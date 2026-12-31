import type { Prisma } from '@prisma/client';

import { executionLimit } from './execution-plans.js';

export function loadExecutionLimits(env = process.env) {
  return {
    monthly: executionLimit.parse(env.RUN_MONTHLY_LIMIT ?? 20),
    pending: executionLimit.parse(env.RUN_PENDING_LIMIT ?? 2),
  };
}

export function utcMonth(now: Date) {
  const start = new Date(now);
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { start, end };
}

export async function organizationUsage(
  database: Pick<Prisma.TransactionClient, 'testRun' | 'organization'>,
  organizationId: string,
  limits: ReturnType<typeof loadExecutionLimits>,
  now = new Date(),
) {
  const { start, end } = utcMonth(now);
  const [used, pending, organization] = await Promise.all([
    database.testRun.count({ where: { organizationId, createdAt: { gte: start, lt: end } } }),
    database.testRun.count({ where: { organizationId, status: { in: ['QUEUED', 'RUNNING'] } } }),
    database.organization.findUnique({
      where: { id: organizationId },
      select: { executionPlan: { select: { slug: true, name: true, monthlyLimit: true, pendingLimit: true, projectLimit: true } } },
    }),
  ]);
  const plan = organization?.executionPlan;
  const monthly = plan?.monthlyLimit ?? limits.monthly;
  return {
    plan: plan ? { slug: plan.slug, name: plan.name, projectLimit: plan.projectLimit } : null,
    monthly: { limit: monthly, used, remaining: Math.max(0, monthly - used), resetsAt: end },
    pending: { limit: plan?.pendingLimit ?? limits.pending, used: pending },
  };
}

export const runSummary = {
  id: true, testVersionId: true, status: true, createdAt: true, startedAt: true, finishedAt: true,
} as const;

export async function activeVersion(
  transaction: Prisma.TransactionClient, organizationId: string, testVersionId: string,
) {
  const rows = await transaction.$queryRaw<{ id: string }[]>`
    SELECT v.id FROM "TestVersion" v
    JOIN "TestCase" t ON t.id = v."testCaseId" AND t."organizationId" = v."organizationId"
    JOIN "Project" p ON p.id = t."projectId" AND p."organizationId" = t."organizationId"
    WHERE v.id = ${testVersionId}::uuid AND v."organizationId" = ${organizationId}::uuid
      AND p."archivedAt" IS NULL FOR UPDATE OF p
  `;
  return rows.length > 0;
}

export async function lockOrganization(transaction: Prisma.TransactionClient, organizationId: string) {
  await transaction.$queryRaw`
    SELECT id FROM "Organization" WHERE id = ${organizationId}::uuid FOR NO KEY UPDATE
  `;
}

export async function hasProjectSlot(transaction: Prisma.TransactionClient, organizationId: string) {
  const organization = await transaction.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { executionPlan: { select: { projectLimit: true } } },
  });
  const projectLimit = organization.executionPlan?.projectLimit;
  if (projectLimit == null) return true;
  const active = await transaction.project.count({ where: { organizationId, archivedAt: null } });
  return active < projectLimit;
}

export async function admitRun(
  transaction: Prisma.TransactionClient,
  input: { organizationId: string; testVersionId: string; requestKey: string },
  limits: ReturnType<typeof loadExecutionLimits>,
) {
  const { organizationId, testVersionId, requestKey } = input;
  await lockOrganization(transaction, organizationId);
  const replay = await transaction.testRun.findUnique({
    where: { organizationId_requestKey: { organizationId, requestKey } }, select: runSummary,
  });
  if (replay) {
    return replay.testVersionId === testVersionId
      ? { outcome: 'QUEUED' as const, run: replay }
      : { outcome: 'CONFLICT' as const };
  }
  if (!(await activeVersion(transaction, organizationId, testVersionId))) {
    return { outcome: 'INACTIVE_PROJECT' as const };
  }
  const acceptedAt = new Date();
  const usage = await organizationUsage(transaction, organizationId, limits, acceptedAt);
  if (usage.monthly.remaining === 0) return { outcome: 'MONTHLY_LIMIT' as const };
  if (usage.pending.used >= usage.pending.limit) return { outcome: 'PENDING_LIMIT' as const };
  const run = await transaction.testRun.create({
    data: { ...input, createdAt: acceptedAt }, select: runSummary,
  });
  return { outcome: 'QUEUED' as const, run };
}
