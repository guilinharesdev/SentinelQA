CREATE TYPE "ArtifactStorage" AS ENUM ('LOCAL', 'S3');

ALTER TABLE "TestRun" ADD COLUMN "managedArtifacts" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "TestRun_organizationId_id_key" ON "TestRun"("organizationId", "id");

CREATE TABLE "ExecutionArtifact" (
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "storage" "ArtifactStorage" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "retryAfter" TIMESTAMP(3),
    CONSTRAINT "ExecutionArtifact_pkey" PRIMARY KEY ("organizationId", "runId", "attemptId", "position"),
    CONSTRAINT "ExecutionArtifact_position_check" CHECK ("position" BETWEEN 1 AND 50)
);

CREATE INDEX "ExecutionArtifact_deletedAt_expiresAt_idx" ON "ExecutionArtifact"("deletedAt", "expiresAt");

ALTER TABLE "ExecutionArtifact" ADD CONSTRAINT "ExecutionArtifact_organizationId_runId_fkey"
    FOREIGN KEY ("organizationId", "runId") REFERENCES "TestRun"("organizationId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
