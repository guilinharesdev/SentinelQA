ALTER TABLE "ExecutionPlan" ADD COLUMN "projectLimit" INTEGER;
ALTER TABLE "ExecutionPlan" ADD CONSTRAINT "ExecutionPlan_projectLimit_check"
    CHECK ("projectLimit" BETWEEN 1 AND 100000);
