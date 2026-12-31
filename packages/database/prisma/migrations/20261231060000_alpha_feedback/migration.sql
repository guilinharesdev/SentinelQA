CREATE TYPE "AlphaFeedbackCategory" AS ENUM ('BUG', 'SUGGESTION', 'OTHER');
CREATE TABLE "AlphaFeedback" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "runId" UUID,
    "category" "AlphaFeedbackCategory" NOT NULL,
    "message" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    CONSTRAINT "AlphaFeedback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AlphaFeedback_organizationId_createdAt_id_idx" ON "AlphaFeedback"("organizationId", "createdAt", "id");
CREATE INDEX "AlphaFeedback_organizationId_authorId_createdAt_idx" ON "AlphaFeedback"("organizationId", "authorId", "createdAt");
ALTER TABLE "AlphaFeedback" ADD CONSTRAINT "AlphaFeedback_organizationId_authorId_fkey"
    FOREIGN KEY ("organizationId", "authorId") REFERENCES "Membership"("organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlphaFeedback" ADD CONSTRAINT "AlphaFeedback_organizationId_runId_fkey"
    FOREIGN KEY ("organizationId", "runId") REFERENCES "TestRun"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
