import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { commercialPlans } from '../shared/commercial-plans.js';

export const executionLimit = z.coerce.number().int().min(1).max(100000);
const slugSchema = z.string().max(40).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const planDefinition = z.object({
  slug: slugSchema,
  name: z.string().trim().min(1).max(100),
  monthlyLimit: executionLimit,
  pendingLimit: executionLimit,
  projectLimit: executionLimit.nullable().optional(),
});

export async function saveExecutionPlan(database: PrismaClient, input: unknown) {
  const plan = planDefinition.parse(input);
  const { slug, ...fields } = plan;
  return database.executionPlan.upsert({
    where: { slug }, create: plan, update: fields,
  });
}

export async function assignExecutionPlan(database: PrismaClient, organization: string, plan: string | null) {
  const id = z.string().uuid().parse(organization);
  const planSlug = plan === null ? null : slugSchema.parse(plan);
  return database.organization.update({
    where: { id }, data: { planSlug }, select: { id: true, planSlug: true },
  });
}

export async function initializeExecutionPlans(database: PrismaClient, rawPendingLimit: string) {
  const pendingLimit = executionLimit.parse(rawPendingLimit);
  return database.executionPlan.createMany({
    data: commercialPlans.flatMap(({ slug, name, monthlyCredits, projectLimit }) =>
      monthlyCredits === null ? [] : [{
        slug, name, monthlyLimit: monthlyCredits, projectLimit, pendingLimit,
      }]),
    skipDuplicates: true,
  });
}
