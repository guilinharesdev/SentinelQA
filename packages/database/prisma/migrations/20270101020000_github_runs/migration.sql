CREATE TABLE "GitHubRun" (
  "runId" UUID PRIMARY KEY REFERENCES "TestRun"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "installationId" TEXT NOT NULL,
  "repositoryId" TEXT NOT NULL,
  "deploymentId" TEXT NOT NULL,
  "commitSha" TEXT NOT NULL
);
