CREATE TABLE "BillingSubscription" (
  "organizationId" UUID PRIMARY KEY REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "providerSubscriptionId" TEXT UNIQUE,
  "providerCustomerId" TEXT UNIQUE,
  "planSlug" VARCHAR(40) NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "BillingEvent" (
  "id" TEXT PRIMARY KEY,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
