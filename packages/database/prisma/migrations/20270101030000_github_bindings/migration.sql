CREATE TABLE "GitHubBinding" (
  "id" VARCHAR(64) PRIMARY KEY,
  "organizationId" UUID NOT NULL,
  "testVersionId" UUID,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "GitHubBinding_organizationId_testVersionId_fkey"
    FOREIGN KEY ("organizationId", "testVersionId") REFERENCES "TestVersion"("organizationId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "GitHubBinding_organizationId_idx" ON "GitHubBinding"("organizationId");
