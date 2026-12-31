CREATE TABLE "AlphaInvite" (
    "id" UUID NOT NULL,
    "digest" VARCHAR(64) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "AlphaInvite_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AlphaInvite_digest_key" ON "AlphaInvite"("digest");
CREATE INDEX "AlphaInvite_email_expiresAt_idx" ON "AlphaInvite"("email", "expiresAt");
