import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { activeVersion, admitRun, loadExecutionLimits, lockOrganization } from '../../packages/database/run-admission.js';

const githubId = z.number().int().positive().safe();
const bindingSchema = z.object({
  installationId: githubId,
  repositoryId: githubId,
  environment: z.string().min(1).max(255),
  organizationId: z.string().uuid(),
  testVersionId: z.string().uuid().optional(),
  repositoryName: z.string().min(1).max(255).optional(),
}).strict();
export function githubBindings() {
  return z.array(bindingSchema).parse(JSON.parse(process.env.GITHUB_APP_BINDINGS ?? '[]'));
}

export function hasGitHubBinding(organizationId: string,
  association: { installationId: string; repositoryId: string }) {
  return githubBindings().some((binding) =>
    binding.organizationId === organizationId &&
    String(binding.installationId) === association.installationId &&
    String(binding.repositoryId) === association.repositoryId);
}

function bindingKey(binding: Pick<z.infer<typeof bindingSchema>, 'installationId' | 'repositoryId' | 'environment' | 'organizationId'>) {
  return createHash('sha256').update(JSON.stringify([
    binding.installationId, binding.repositoryId, binding.environment, binding.organizationId,
  ])).digest('hex');
}

function bindingSettings(organizationId: string) {
  return githubBindings().filter((binding) => binding.organizationId === organizationId)
    .map((binding) => ({ ...binding, id: bindingKey(binding) }));
}

export async function listGitHubBindings(database: PrismaClient, organizationId: string) {
  const settings = bindingSettings(organizationId);
  if (!settings.length) return { items: [] };
  const saved = await database.gitHubBinding.findMany({
    where: { organizationId, id: { in: settings.map(({ id }) => id) } },
  });
  const overrides = new Map(saved.map((entry) => [entry.id, entry]));
  return { items: settings.map((binding) => {
    const entry = overrides.get(binding.id);
    return {
      id: binding.id,
      repository: binding.repositoryName ?? 'GitHub #' + binding.repositoryId,
      environment: binding.environment,
      enabled: entry?.enabled ?? Boolean(binding.testVersionId),
      testVersionId: entry?.testVersionId ?? binding.testVersionId ?? null,
    };
  }) };
}

export async function saveGitHubBinding(database: PrismaClient, organizationId: string, id: string,
  input: { enabled: boolean; testVersionId?: string }) {
  return database.$transaction(async (tx) => {
    await lockOrganization(tx, organizationId);
    const binding = bindingSettings(organizationId).find((item) => item.id === id);
    if (!binding) throw new NotFoundException('GitHub binding not found');
    const previous = await tx.gitHubBinding.findUnique({ where: { id } });
    const testVersionId = input.testVersionId ?? previous?.testVersionId ?? binding.testVersionId ?? null;
    if ((input.enabled || input.testVersionId !== undefined) &&
        (!testVersionId || !(await activeVersion(tx, organizationId, testVersionId)))) {
      throw new NotFoundException('Active test version not found');
    }
    await tx.gitHubBinding.upsert({
      where: { id },
      create: { id, organizationId, enabled: input.enabled, testVersionId },
      update: { enabled: input.enabled, testVersionId },
    });
    return { id, enabled: input.enabled, testVersionId };
  });
}

const payloadSchema = z.object({
  installation: z.object({ id: githubId }),
  repository: z.object({ id: githubId }),
  deployment: z.object({ id: githubId, sha: z.string().regex(/^[a-f0-9]{40}$/i), environment: z.string() }),
  deployment_status: z.object({ state: z.string() }),
});

export async function githubWebhook(
  database: PrismaClient,
  body: Buffer | undefined,
  signature: string | undefined,
  event: string | undefined,
  limits: ReturnType<typeof loadExecutionLimits>,
) {
  const secret = process.env.GITHUB_APP_WEBHOOK_SECRET;
  if (!secret) throw new NotFoundException();
  if (!body || !signature || !/^sha256=[a-f0-9]{64}$/.test(signature) ||
      !timingSafeEqual(createHmac('sha256', secret).update(body).digest(), Buffer.from(signature.slice(7), 'hex'))) {
    throw new BadRequestException('Invalid GitHub webhook signature');
  }
  if (event !== 'deployment_status') return;
  let payload: z.infer<typeof payloadSchema>;
  try {
    payload = payloadSchema.parse(JSON.parse(body.toString('utf8')));
  } catch {
    throw new BadRequestException('Invalid GitHub deployment status');
  }
  if (payload.deployment_status.state !== 'success') return;

  const bindings = githubBindings();
  const matches = bindings.filter((binding) => binding.installationId === payload.installation.id &&
    binding.repositoryId === payload.repository.id && binding.environment === payload.deployment.environment);
  if (!matches.length) return;
  if (matches.length > 1) throw new Error('Duplicate GitHub deployment binding');
  const binding = matches[0];
  const { organizationId } = binding;
  const keySource = [payload.installation.id, payload.repository.id, payload.deployment.id].join(':');
  const hash = createHash('sha256').update('sentinel-github-deployment:' + keySource).digest('hex');
  const requestKey = hash.slice(0, 8) + '-' + hash.slice(8, 12) + '-8' + hash.slice(13, 16) +
    '-8' + hash.slice(17, 20) + '-' + hash.slice(20, 32);

  await database.$transaction(async (transaction) => {
    await lockOrganization(transaction, organizationId);
    const override = await transaction.gitHubBinding.findUnique({ where: { id: bindingKey(binding) } });
    const testVersionId = override ? override.testVersionId : binding.testVersionId;
    if (!testVersionId || override?.enabled === false) return;
    const existing = await transaction.testRun.findUnique({
      where: { organizationId_requestKey: { organizationId, requestKey } }, select: { id: true },
    });
    if (existing) return;
    const result = await admitRun(transaction, { organizationId, testVersionId, requestKey }, limits);
    if (result.outcome === 'INACTIVE_PROJECT') return;
    if (result.outcome !== 'QUEUED') {
      throw new HttpException({ code: 'RUN_' + result.outcome }, result.outcome === 'CONFLICT' ? 409 : 429);
    }
    await transaction.gitHubRun.createMany({
      skipDuplicates: true,
      data: {
        runId: result.run.id,
        installationId: String(payload.installation.id),
        repositoryId: String(payload.repository.id),
        deploymentId: String(payload.deployment.id),
        commitSha: payload.deployment.sha,
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}
