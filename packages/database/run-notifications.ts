import { Prisma, type PrismaClient, type TestRunStatus } from '@prisma/client';

export async function publishRunResult(
  database: PrismaClient,
  execution: { id: string; organizationId: string; testVersionId: string; attemptId: string },
  status: TestRunStatus,
  report: Prisma.InputJsonValue,
) {
  const { id, organizationId, testVersionId, attemptId } = execution;
  const eligible = status === 'PASSED' || status === 'FAILED';
  await database.$transaction(async (transaction) => {
    if (eligible) {
      // Serialize result transitions even when different workers finish the same version.
      await transaction.$queryRaw`
        SELECT id FROM "TestVersion" WHERE id = ${testVersionId}::uuid FOR NO KEY UPDATE
      `;
    }
    const previous = eligible ? await transaction.testRun.findFirst({
      where: { organizationId, testVersionId, status: { in: ['PASSED', 'FAILED'] }, finishedAt: { not: null } },
      orderBy: [{ finishedAt: 'desc' }, { id: 'desc' }],
      select: { status: true, finishedAt: true },
    }) : null;
    const finishedAt = new Date(Math.max(Date.now(), (previous?.finishedAt?.getTime() ?? 0) + 1));
    const updated = await transaction.testRun.updateMany({
      where: { id, organizationId, testVersionId, status: 'RUNNING', attemptId },
      data: { status, report, finishedAt },
    });
    if (!eligible || !updated.count) return;

    const kind = status === 'FAILED' && previous?.status !== 'FAILED'
      ? 'TEST_FAILED'
      : status === 'PASSED' && previous?.status === 'FAILED' ? 'TEST_RECOVERED' : null;
    if (kind) {
      await transaction.runNotification.create({ data: { organizationId, runId: id, kind, createdAt: finishedAt } });
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
