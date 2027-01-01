import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { githubWebhook } from '../apps/api/github.js';

test('GitHub deployments use only the bound version and share the normal idempotent run admission', async (context) => {
  const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const testVersionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const secret = 'local-test-secret';
  const previousSecret = process.env.GITHUB_APP_WEBHOOK_SECRET;
  const previousBindings = process.env.GITHUB_APP_BINDINGS;
  process.env.GITHUB_APP_WEBHOOK_SECRET = secret;
  process.env.GITHUB_APP_BINDINGS = JSON.stringify([
    { installationId: 8, repositoryId: 9, environment: 'study-lab', organizationId, testVersionId },
  ]);
  context.after(() => {
    if (previousSecret === undefined) delete process.env.GITHUB_APP_WEBHOOK_SECRET;
    else process.env.GITHUB_APP_WEBHOOK_SECRET = previousSecret;
    if (previousBindings === undefined) delete process.env.GITHUB_APP_BINDINGS;
    else process.env.GITHUB_APP_BINDINGS = previousBindings;
  });
  type Run = { id: string; organizationId: string; testVersionId: string; requestKey: string };
  const runs = new Map<string, Run>();
  const associations = new Map<string, object>();
  let override: { enabled: boolean; testVersionId: string } | null = null;
  const transaction = {
    gitHubBinding: { findUnique: async () => override },
    $queryRaw: async () => [{ id: testVersionId }],
    organization: { findUnique: async () => null },
    testRun: {
      findUnique: async ({ where }: { where: { organizationId_requestKey: { requestKey: string } } }) =>
        runs.get(where.organizationId_requestKey.requestKey),
      count: async () => runs.size,
      create: async ({ data }: { data: Omit<Run, 'id'> }) => {
        const run = { id: 'run-1', ...data };
        runs.set(data.requestKey, run);
        return run;
      },
    },
    gitHubRun: {
      createMany: async ({ data }: { data: { runId: string } }) => {
        if (!associations.has(data.runId)) associations.set(data.runId, data);
      },
    },
  };
  const database = { $transaction: (fn: (tx: typeof transaction) => unknown) => fn(transaction) } as unknown as PrismaClient;
  async function deliver({ repositoryId = 9, deploymentId = 10, state = 'success', signingSecret = secret } = {}) {
    const body = Buffer.from(JSON.stringify({
      installation: { id: 8 }, repository: { id: repositoryId },
      deployment: { id: deploymentId, sha: 'a'.repeat(40), environment: 'study-lab' },
      deployment_status: { state, environment_url: 'https://ignored.invalid' },
    }));
    const signature = 'sha256=' + createHmac('sha256', signingSecret).update(body).digest('hex');
    await githubWebhook(database, body, signature, 'deployment_status', { monthly: 20, pending: 1 });
  }

  await assert.rejects(deliver({ signingSecret: 'invalid' }), { status: 400 });
  await deliver({ state: 'failure' });
  await deliver({ repositoryId: 4 });
  assert.equal(runs.size, 0);
  await deliver();
  await deliver();
  assert.equal(runs.size, 1);
  assert.equal([...runs.values()][0].testVersionId, testVersionId);
  assert.deepEqual(associations.get('run-1'), {
    runId: 'run-1', installationId: '8', repositoryId: '9', deploymentId: '10', commitSha: 'a'.repeat(40),
  });
  await assert.rejects(deliver({ deploymentId: 11 }), { status: 429 });
  override = { enabled: false, testVersionId };
  await deliver({ deploymentId: 11 });
  assert.equal(runs.size, 1);
});
