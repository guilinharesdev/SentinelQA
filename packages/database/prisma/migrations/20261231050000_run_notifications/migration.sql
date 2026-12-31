CREATE TYPE "RunNotificationKind" AS ENUM ('TEST_FAILED', 'TEST_RECOVERED');

CREATE TABLE "RunNotification" (
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "kind" "RunNotificationKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RunNotification_pkey" PRIMARY KEY ("organizationId", "runId")
);

CREATE TABLE "NotificationRead" (
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotificationRead_pkey" PRIMARY KEY ("organizationId", "runId", "userId")
);

CREATE INDEX "RunNotification_organizationId_createdAt_runId_idx" ON "RunNotification"("organizationId", "createdAt", "runId");
CREATE INDEX "NotificationRead_organizationId_userId_idx" ON "NotificationRead"("organizationId", "userId");
CREATE INDEX "TestRun_testVersionId_finishedAt_id_idx" ON "TestRun"("testVersionId", "finishedAt", "id");

ALTER TABLE "RunNotification" ADD CONSTRAINT "RunNotification_organizationId_runId_fkey"
    FOREIGN KEY ("organizationId", "runId") REFERENCES "TestRun"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationRead" ADD CONSTRAINT "NotificationRead_organizationId_runId_fkey"
    FOREIGN KEY ("organizationId", "runId") REFERENCES "RunNotification"("organizationId", "runId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NotificationRead" ADD CONSTRAINT "NotificationRead_organizationId_userId_fkey"
    FOREIGN KEY ("organizationId", "userId") REFERENCES "Membership"("organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
