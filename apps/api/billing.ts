import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadRequestException, ConflictException, ServiceUnavailableException } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { lockOrganization } from '../../packages/database/run-admission.js';

export const billingPlan = z.enum(['indie', 'startup', 'team']);
type BillingPlan = z.infer<typeof billingPlan>;

interface BillingProvider {
  checkout(organizationId: string, plan: BillingPlan, origin: string, key: string, expiresAt: number): Promise<string>;
  readEvent(body: Buffer, signature: string): z.infer<typeof eventSchema>;
  subscription(id: string): Promise<z.infer<typeof subscriptionSchema>>;
  price(plan: BillingPlan): string;
}

const eventSchema = z.object({
  id: z.string(), type: z.string(), livemode: z.literal(false),
  data: z.object({ object: z.object({
    id: z.string(), metadata: z.object({ organizationId: z.string().uuid().optional() }).nullish(),
  }) }),
});
const subscriptionSchema = z.object({
  id: z.string(), customer: z.string(), status: z.string(), livemode: z.literal(false),
  metadata: z.object({ organizationId: z.string().uuid(), plan: billingPlan, checkoutKey: z.string() }),
  items: z.object({ data: z.array(z.object({ price: z.object({ id: z.string() }), quantity: z.literal(1) })).length(1) }),
});

function provider(): BillingProvider {
  const secret = process.env.STRIPE_TEST_SECRET_KEY;
  const signingSecret = process.env.STRIPE_TEST_WEBHOOK_SECRET;
  const prices = {
    indie: process.env.STRIPE_TEST_PRICE_INDIE,
    startup: process.env.STRIPE_TEST_PRICE_STARTUP,
    team: process.env.STRIPE_TEST_PRICE_TEAM,
  };
  if (process.env.BILLING_SANDBOX !== 'true' || !secret?.startsWith('sk_test_') ||
      !signingSecret?.startsWith('whsec_') ||
      Object.values(prices).some((price) => !price?.startsWith('price_')) ||
      new Set(Object.values(prices)).size !== 3) {
    throw new ServiceUnavailableException('Billing sandbox is unavailable');
  }

  async function stripe(path: string, form?: URLSearchParams, key?: string): Promise<unknown> {
    const headers = new Headers({ Authorization: 'Bearer ' + secret, 'Stripe-Version': '2025-02-24.acacia' });
    if (key) headers.set('Idempotency-Key', key);
    const response = await fetch('https://api.stripe.com/v1/' + path, {
      method: form ? 'POST' : 'GET', body: form, headers, signal: AbortSignal.timeout(8000),
    }).catch(() => { throw new ServiceUnavailableException('Stripe sandbox is unavailable'); });
    if (!response.ok) throw new ServiceUnavailableException('Stripe sandbox rejected the request');
    return response.json();
  }

  return {
    price: (plan) => prices[plan]!,
    async checkout(organizationId, plan, origin, key, expiresAt) {
      const session = z.object({ client_secret: z.string(), livemode: z.literal(false) }).parse(
        await stripe('checkout/sessions', new URLSearchParams({
          mode: 'subscription', ui_mode: 'embedded', expires_at: String(expiresAt),
          return_url: origin + '/painel?checkout={CHECKOUT_SESSION_ID}',
          'line_items[0][price]': prices[plan]!, 'line_items[0][quantity]': '1',
          'subscription_data[metadata][organizationId]': organizationId,
          'subscription_data[metadata][plan]': plan,
          'subscription_data[metadata][checkoutKey]': key,
        }), key),
      );
      return session.client_secret;
    },
    readEvent(body, signature) {
      const parts = signature.split(',');
      const timestamp = parts.find((part) => part.startsWith('t='))?.slice(2);
      if (!timestamp || !/^\d+$/.test(timestamp) ||
          Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
        throw new BadRequestException('Invalid Stripe signature timestamp');
      }
      const digest = createHmac('sha256', signingSecret).update(timestamp + '.').update(body).digest();
      if (!parts.some((part) => /^v1=[a-f0-9]{64}$/.test(part) &&
          timingSafeEqual(digest, Buffer.from(part.slice(3), 'hex')))) {
        throw new BadRequestException('Invalid Stripe signature');
      }
      try {
        return eventSchema.parse(JSON.parse(body.toString('utf8')));
      } catch {
        throw new BadRequestException('Invalid Stripe test event');
      }
    },
    async subscription(id) {
      return subscriptionSchema.parse(await stripe('subscriptions/' + encodeURIComponent(id)));
    },
  };
}

export async function startBillingCheckout(database: PrismaClient, organizationId: string, plan: BillingPlan, origin: string) {
  const payment = provider();
  const reservation = await database.$transaction(async (tx) => {
    await lockOrganization(tx, organizationId);
    const current = await tx.billingSubscription.findUnique({ where: { organizationId } });
    const age = current ? Date.now() - current.updatedAt.getTime() : Infinity;
    const recent = age < 24 * 3600_000;
    if (current?.status === 'pending_checkout' && recent) {
      if (current.planSlug !== plan || age >= 23 * 3600_000) throw new ConflictException('A checkout is already pending');
      return current;
    }
    if (current && !['pending_checkout', 'canceled', 'incomplete_expired'].includes(current.status)) {
      throw new ConflictException('The organization already has a subscription');
    }
    await tx.executionPlan.findUniqueOrThrow({ where: { slug: plan } });
    return tx.billingSubscription.upsert({
      where: { organizationId },
      create: { organizationId, planSlug: plan, status: 'pending_checkout' },
      update: { planSlug: plan, status: 'pending_checkout', providerSubscriptionId: null, providerCustomerId: null },
    });
  });
  return { clientSecret: await payment.checkout(organizationId, plan, origin,
    organizationId + ':' + reservation.updatedAt.toISOString(),
    Math.floor(reservation.updatedAt.getTime() / 1000) + 24 * 3600) };
}

export async function applyBillingEvent(database: PrismaClient, body: Buffer, signature: string) {
  const payment = provider();
  const event = payment.readEvent(body, signature);
  if (!['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) return;
  const { id, metadata } = event.data.object;
  const organizationId = metadata?.organizationId;
  if (!organizationId) return;

  await database.$transaction(async (tx) => {
    await lockOrganization(tx, organizationId);
    const reservation = await tx.billingSubscription.findUnique({ where: { organizationId } });
    if (!reservation || (reservation.providerSubscriptionId && reservation.providerSubscriptionId !== id)) return;
    const inserted = await tx.billingEvent.createMany({ data: { id: event.id }, skipDuplicates: true });
    if (!inserted.count) return;
    const subscription = await payment.subscription(id);
    const { plan } = subscription.metadata;
    if (subscription.metadata.organizationId !== organizationId || reservation.planSlug !== plan ||
        (!reservation.providerSubscriptionId && subscription.metadata.checkoutKey !== organizationId + ':' + reservation.updatedAt.toISOString()) ||
        subscription.items.data[0].price.id !== payment.price(plan) ||
        (reservation.providerCustomerId && reservation.providerCustomerId !== subscription.customer)) return;

    await tx.billingSubscription.update({
      where: { organizationId },
      data: { status: subscription.status, providerSubscriptionId: id, providerCustomerId: subscription.customer },
    });
    const entitled = ['active', 'trialing'].includes(subscription.status);
    const ended = ['canceled', 'unpaid', 'incomplete_expired'].includes(subscription.status);
    if (entitled || ended) {
      const slug = entitled ? plan : 'free';
      const target = await tx.executionPlan.findUniqueOrThrow({ where: { slug } });
      await tx.organization.update({ where: { id: organizationId }, data: { planSlug: target.slug } });
    }
  }, { timeout: 12000 });
}
