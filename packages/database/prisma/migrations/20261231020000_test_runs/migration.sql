-- CreateEnum
CREATE TYPE "TestRunStatus" AS ENUM ('QUEUED', 'RUNNING', 'PASSED', 'FAILED', 'TIMED_OUT', 'INFRASTRUCTURE_ERROR');

-- CreateTable
CREATE TABLE "TestRun" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "testVersionId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "status" "TestRunStatus" NOT NULL DEFAULT 'QUEUED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "attemptId" UUID,
    "report" JSONB,

    CONSTRAINT "TestRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TestRun_organizationId_createdAt_id_idx" ON "TestRun"("organizationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "TestRun_status_id_idx" ON "TestRun"("status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TestRun_organizationId_requestKey_key" ON "TestRun"("organizationId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "TestVersion_organizationId_id_key" ON "TestVersion"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "TestRun" ADD CONSTRAINT "TestRun_organizationId_testVersionId_fkey" FOREIGN KEY ("organizationId", "testVersionId") REFERENCES "TestVersion"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
