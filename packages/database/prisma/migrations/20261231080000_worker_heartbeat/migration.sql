CREATE TABLE "WorkerHeartbeat" (
    "service" VARCHAR(32) NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorkerHeartbeat_pkey" PRIMARY KEY ("service")
);
