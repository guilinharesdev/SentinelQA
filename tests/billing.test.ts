import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { applyBillingEvent } from '../apps/api/billing.js';

test('sandbox billing binds checkout, rejects invalid signatures and deduplicates events', async (context) => {
  const settings = {
    BILLING_SANDBOX: 'true', STRIPE_TEST_SECRET_KEY: 'sk_test_fixture',
    STRIPE_TEST_WEBHOOK_SECRET: 'whsec_fixture', STRIPE_TEST_PRICE_INDIE: 'price_indie',
    STRIPE_TEST_PRICE_STARTUP: 'price_startup', STRIPE_TEST_PRICE_TEAM: 'price_team',
  };
  const previous = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  Object.assign(process.env, settings);
  context.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const organizationId = '11111111-1111-4111-8111-111111111111';
  const reservation = {
    planSlug: 'indie', updatedAt: new Date(), status: 'pending_checkout',
    providerSubscriptionId: null, providerCustomerId: null,
  };
  const events = new Set<string>();
  const planChanges: string[] = [];
  const transaction = {
    $queryRaw: async () => [],
    billingSubscription: {
      findUnique: async () => reservation,
      update: async ({ data }: { data: object }) => Object.assign(reservation, data),
    },
    billingEvent: {
      createMany: async ({ data }: { data: { id: string } }) => {
        if (events.has(data.id)) return { count: 0 };
        events.add(data.id);
        return { count: 1 };
      },
    },
    executionPlan: { findUniqueOrThrow: async ({ where }: { where: { slug: string } }) => where },
    organization: { update: async ({ data }: { data: { planSlug: string } }) => planChanges.push(data.planSlug) },
  };
  const database = { $transaction: (fn: (tx: typeof transaction) => unknown) => fn(transaction) } as unknown as PrismaClient;
  let checkoutKey = 'different-checkout';
  let status = 'active';
  const stripe = context.mock.method(globalThis, 'fetch', async () => Response.json({
    id: 'sub_fixture', customer: 'cus_fixture', status, livemode: false,
    metadata: { organizationId, plan: 'indie', checkoutKey },
    items: { data: [{ price: { id: 'price_indie' }, quantity: 1 }] },
  }));

  async function deliver(id: string, type: string, validSignature = true) {
    const body = Buffer.from(JSON.stringify({
      id, type, livemode: false, data: { object: { id: 'sub_fixture', metadata: { organizationId } } },
    }));
    const timestamp = Math.floor(Date.now() / 1000);
    const digest = createHmac('sha256', validSignature ? settings.STRIPE_TEST_WEBHOOK_SECRET : 'wrong-secret')
      .update(timestamp + '.').update(body).digest('hex');
    await applyBillingEvent(database, body, 't=' + timestamp + ',v1=' + digest);
  }

  await assert.rejects(deliver('evt_invalid', 'customer.subscription.created', false), /Invalid Stripe signature/);
  assert.equal(events.size, 0);
  await deliver('evt_unrelated', 'customer.subscription.created');
  assert.deepEqual(planChanges, []);

  checkoutKey = organizationId + ':' + reservation.updatedAt.toISOString();
  await deliver('evt_active', 'customer.subscription.created');
  await deliver('evt_active', 'customer.subscription.created');
  assert.deepEqual(planChanges, ['indie']);
  assert.equal(stripe.mock.callCount(), 2);

  status = 'canceled';
  await deliver('evt_canceled', 'customer.subscription.deleted');
  await deliver('evt_late', 'customer.subscription.updated');
  assert.deepEqual(planChanges, ['indie', 'free', 'free']);
  assert.equal(reservation.status, 'canceled');
});
