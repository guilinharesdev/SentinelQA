CREATE TABLE "ExecutionPlan" (
    "slug" VARCHAR(40) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "monthlyLimit" INTEGER NOT NULL,
    "pendingLimit" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExecutionPlan_pkey" PRIMARY KEY ("slug"),
    CONSTRAINT "ExecutionPlan_monthlyLimit_check" CHECK ("monthlyLimit" BETWEEN 1 AND 100000),
    CONSTRAINT "ExecutionPlan_pendingLimit_check" CHECK ("pendingLimit" BETWEEN 1 AND 100000)
);
ALTER TABLE "Organization" ADD COLUMN "planSlug" VARCHAR(40);
CREATE INDEX "Organization_planSlug_idx" ON "Organization"("planSlug");
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_planSlug_fkey"
    FOREIGN KEY ("planSlug") REFERENCES "ExecutionPlan"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;
