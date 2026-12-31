CREATE TYPE "RunCadence" AS ENUM ('HOURLY', 'DAILY', 'WEEKLY');
CREATE TYPE "ScheduleOutcome" AS ENUM ('QUEUED', 'MONTHLY_LIMIT', 'PENDING_LIMIT', 'INACTIVE_PROJECT');

CREATE TABLE "RunSchedule" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "testVersionId" UUID NOT NULL,
    "cadence" "RunCadence" NOT NULL,
    "nextAt" TIMESTAMP(3) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastDueAt" TIMESTAMP(3),
    "lastOutcome" "ScheduleOutcome",
    "lastRunId" UUID,
    CONSTRAINT "RunSchedule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RunSchedule_organizationId_testVersionId_key" ON "RunSchedule"("organizationId", "testVersionId");
CREATE INDEX "RunSchedule_enabled_nextAt_id_idx" ON "RunSchedule"("enabled", "nextAt", "id");
ALTER TABLE "RunSchedule" ADD CONSTRAINT "RunSchedule_organizationId_testVersionId_fkey"
    FOREIGN KEY ("organizationId", "testVersionId") REFERENCES "TestVersion"("organizationId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;
