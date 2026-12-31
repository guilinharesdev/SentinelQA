import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createApi } from '../../apps/api/application.js';
import { assignExecutionPlan, initializeExecutionPlans, saveExecutionPlan } from '../../packages/database/execution-plans.js';
import { publishRunResult } from '../../packages/database/run-notifications.js';
import { artifactKey, createArtifactStore } from '../../packages/shared/artifact-store.js';
import { expireArtifacts, startRunWorker } from '../../apps/worker/queued-runs.js';

test('queues durable runs and publishes tenant-scoped results and screenshots', { timeout: 120_000 }, async () => {
  assert.ok(process.env.DATABASE_URL, 'Point DATABASE_URL at a migrated test database');
  const redisUrl = process.env.REDIS_URL;
  assert.ok(redisUrl, 'Point REDIS_URL at a dedicated test Redis instance');
  const origin = 'http://localhost:3001';
  const storage = await mkdtemp(join(tmpdir(), 'sentinel-queued-runs-'));
  const oldStorage = process.env.RUN_ARTIFACT_DIR;
  process.env.RUN_ARTIFACT_DIR = storage;
  const oldMonthlyLimit = process.env.RUN_MONTHLY_LIMIT;
  const oldPendingLimit = process.env.RUN_PENDING_LIMIT;
  process.env.RUN_MONTHLY_LIMIT = '3';
  process.env.RUN_PENDING_LIMIT = '2';
  let proposals = 0;
  let investigations = 0;
  const { app, database } = await createApi(origin, 'test', {
    async propose() {
      proposals++;
      return { proposal: {
        supported: true, name: 'Verificar relatório', objective: 'Finalizar e observar o relatório.',
        steps: ['openDefective', 'chooseFour', 'finish', 'verifyReport'],
      } };
    },
  }, {
    async suggest(signals, choices) {
      investigations++;
      assert.equal(signals.assertion, 'assertText');
      assert.ok(choices.includes('reviewExpectedText'));
      assert.doesNotMatch(JSON.stringify(signals), /Session complete|Performance report/);
      return { proposal: { suggestions: ['reviewExpectedText', 'reproduce'] } };
    },
  });
  const users: string[] = [];
  const organizations: string[] = [];
  const planSlug = 'fixture-' + randomUUID().slice(0, 8);
  let seededSlugs: string[] = [];
  const store = createArtifactStore();
  let stopWorker: (() => Promise<void>) | undefined;
  try {
    const server = await app.listen(0, '127.0.0.1');
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1';
    async function call(path: string, cookie = '', body?: unknown, key?: string) {
      return fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          origin, cookie, 'content-type': 'application/json',
          ...(key ? { 'idempotency-key': key } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }
    async function tenant() {
      const account = await call('/auth/register', '', {
        email: randomUUID() + '@example.test', password: 'dedicated fixture password',
      });
      assert.equal(account.status, 201);
      users.push((await account.json()).id);
      const cookie = account.headers.get('set-cookie')!.split(';')[0];
      const organization = await call('/organizations', cookie, { name: 'Isolated fixture' });
      assert.equal(organization.status, 201);
      const { id } = await organization.json();
      organizations.push(id);
      return { cookie, path: '/organizations/' + id };
    }

    const owner = await tenant();
    const outsider = await tenant();
    const projects = owner.path + '/projects';
    const newProject = await call(projects, owner.cookie, { name: 'Study Lab' });
    assert.equal(newProject.status, 201);
    const project = await newProject.json();
    const suite = projects + '/' + project.id + '/test-cases';
    const runs = owner.path + '/test-runs';
    const outsiderRuns = outsider.path + '/test-runs';
    const runIds: string[] = [];
    const keys: string[] = [];
    const versions: string[] = [];
    for (const file of ['passing.json', 'defective.json']) {
      let definition: Record<string, unknown>;
      if (file === 'defective.json') {
        const drafts = projects + '/' + project.id + '/test-drafts';
        const instruction = 'Responda quatro e verifique o relatório no cenário com defeito.';
        assert.equal((await call(outsider.path + '/projects/' + project.id + '/test-drafts',
          outsider.cookie, { instruction })).status, 404);
        assert.equal((await call(drafts, owner.cookie, { instruction: 'Use senha: segredo-ficticio' })).status, 400);
        assert.equal(proposals, 0);
        const generated = await call(drafts, owner.cookie, { instruction });
        assert.equal(generated.status, 200);
        definition = (await generated.json()).plan;
        assert.equal(proposals, 1);
        assert.equal(await database.testCase.count({ where: { projectId: project.id } }), 1);
        assert.equal(await database.testRun.count({ where: { organizationId: organizations[0] } }), 1);
      } else {
        definition = JSON.parse(await readFile(new URL('../fixtures/' + file, import.meta.url), 'utf8'));
      }
      const createCase = await call(suite, owner.cookie, { ...definition, timeoutMs: 45000 });
      assert.equal(createCase.status, 201);
      const testVersionId = (await createCase.json()).versions[0].id;
      const key = randomUUID();
      const created = await call(runs, owner.cookie, { testVersionId }, key);
      assert.equal(created.status, 202);
      const run = await created.json();
      assert.equal(run.status, 'QUEUED');
      const replay = await call(runs, owner.cookie, { testVersionId }, key);
      assert.equal(replay.status, 202);
      assert.equal((await replay.json()).id, run.id);
      assert.equal((await call(outsiderRuns, outsider.cookie, { testVersionId }, key)).status, 404);
      if (keys.length) {
        assert.equal((await call(runs, owner.cookie, { testVersionId }, keys[0])).status, 409);
      }
      keys.push(key);
      versions.push(testVersionId);
      runIds.push(run.id);
    }
    const usageUrl = owner.path + '/usage';
    const usage = await (await call(usageUrl, owner.cookie)).json();
    assert.equal(usage.monthly.used, 2);
    assert.deepEqual(usage.pending, { limit: 2, used: 2 });
    assert.equal((await call(usageUrl, outsider.cookie)).status, 404);
    const pendingLimit = await call(runs, owner.cookie, { testVersionId: versions[0] }, randomUUID());
    assert.equal(pendingLimit.status, 429);
    assert.equal((await pendingLimit.json()).code, 'RUN_PENDING_LIMIT');
    const firstPage = await (await call(runs + '?limit=1', owner.cookie)).json();
    assert.equal(firstPage.items.length, 1);
    const secondPage = await (await call(runs + '?limit=1&cursor=' + firstPage.nextCursor, owner.cookie)).json();
    assert.equal(secondPage.items.length, 1);
    assert.notEqual(firstPage.items[0].id, secondPage.items[0].id);

    // Starting only after both POSTs verifies that dispatch does not depend on a live worker.
    stopWorker = await startRunWorker(database, redisUrl);
    async function finished(id: string) {
      const deadline = Date.now() + 100000;
      do {
        const response = await call(runs + '/' + id, owner.cookie);
        assert.equal(response.status, 200);
        const run = await response.json();
        if (run.finishedAt) return run;
        await delay(250);
      } while (Date.now() < deadline);
      assert.fail('Run did not finish');
    }

    const [passed, failed] = await Promise.all(runIds.map(finished));
    assert.equal(passed.status, 'PASSED', JSON.stringify(passed.report));
    assert.equal(failed.status, 'FAILED', JSON.stringify(failed.report));
    const analysisPath = '/' + failed.id + '/failure-analysis';
    assert.equal((await call(runs + analysisPath, outsider.cookie, {})).status, 404);
    assert.equal((await call(outsiderRuns + analysisPath, outsider.cookie, {})).status, 404);
    assert.equal((await call(runs + '/' + passed.id + '/failure-analysis', owner.cookie, {})).status, 409);
    assert.equal(investigations, 0);
    const analysis = await call(runs + analysisPath, owner.cookie, {});
    assert.equal(analysis.status, 200);
    assert.equal((await analysis.json()).category, 'assertion_mismatch');
    assert.equal(investigations, 1);
    const unchanged = await (await call(runs + '/' + failed.id, owner.cookie)).json();
    assert.deepEqual(unchanged, failed);
    const last = failed.report.steps.at(-1);
    assert.equal(last.expected, 'Performance report');
    assert.equal(last.actual, 'Session complete');
    const imagePath = '/' + failed.id + '/screenshots/' + last.position;
    const image = await call(runs + imagePath, owner.cookie);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal(Buffer.from(await image.arrayBuffer()).subarray(1, 4).toString(), 'PNG');
    assert.equal((await call(runs + imagePath, outsider.cookie)).status, 404);
    assert.equal((await call(outsiderRuns + imagePath, outsider.cookie)).status, 404);
    assert.equal((await call(outsiderRuns + '/' + failed.id, outsider.cookie)).status, 404);
    assert.deepEqual(failed.screenshotPositions, [last.position]);
    const artifact = await database.executionArtifact.findFirstOrThrow({
      where: { organizationId: organizations[0], runId: failed.id, position: last.position },
    });
    assert.equal(artifact.storage, store.storage);
    if (process.env.ARTIFACT_S3_ENDPOINT && process.env.ARTIFACT_S3_BUCKET) {
      const anonymous = await fetch(process.env.ARTIFACT_S3_ENDPOINT + '/' +
        process.env.ARTIFACT_S3_BUCKET + '/' + artifactKey(artifact));
      assert.equal(anonymous.status, 403, 'The bucket must reject anonymous reads');
      await anonymous.body?.cancel();
    }
    await database.executionArtifact.update({
      where: { organizationId_runId_attemptId_position: {
        organizationId: artifact.organizationId, runId: artifact.runId,
        attemptId: artifact.attemptId, position: artifact.position,
      } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await call(runs + imagePath, owner.cookie)).status, 404);
    const expired = await (await call(runs + '/' + failed.id, owner.cookie)).json();
    assert.equal(expired.status, 'FAILED');
    assert.deepEqual(expired.screenshotPositions, []);
    await expireArtifacts(database, store);
    assert.equal(await store.read(artifact), null);
    assert.equal(await database.executionArtifact.count({
      where: { runId: failed.id, deletedAt: { not: null } },
    }), 1);
    await stopWorker();
    stopWorker = undefined;
    const secondProject = await call(projects, owner.cookie, { name: 'Second fixture project' });
    assert.equal(secondProject.status, 201);
    const secondProjectId = (await secondProject.json()).id;
    const secondCase = await call(projects + '/' + secondProjectId + '/test-cases', owner.cookie,
      JSON.parse(await readFile(new URL('../fixtures/passing.json', import.meta.url), 'utf8')));
    assert.equal(secondCase.status, 201);
    const secondVersionId = (await secondCase.json()).versions[0].id;
    const contenders = await Promise.all([versions[0], secondVersionId].map((testVersionId) =>
      call(runs, owner.cookie, { testVersionId }, randomUUID())));
    assert.deepEqual(contenders.map(({ status }) => status).sort(), [202, 429]);
    assert.equal((await contenders.find(({ status }) => status === 429)!.json()).code, 'RUN_MONTHLY_LIMIT');
    const atLimit = await (await call(usageUrl, owner.cookie)).json();
    assert.equal(atLimit.monthly.used, 3);
    assert.equal(atLimit.monthly.remaining, 0);
    assert.equal((await call(runs, owner.cookie, { testVersionId: versions[0] }, keys[0])).status, 202);
    const outsiderUsage = await (await call(outsider.path + '/usage', outsider.cookie)).json();
    assert.equal(outsiderUsage.monthly.used, 0);
    const plan = { slug: planSlug, name: 'Plano de teste', monthlyLimit: 4, pendingLimit: 1, projectLimit: 2 };
    await saveExecutionPlan(database, plan);
    await assignExecutionPlan(database, organizations[0], planSlug);
    const assigned = await (await call(usageUrl, owner.cookie)).json();
    assert.deepEqual(assigned.plan, { slug: planSlug, name: plan.name, projectLimit: 2 });
    assert.equal(assigned.monthly.used, 3);
    assert.equal(assigned.monthly.limit, 4);
    const planQueueLimit = await call(runs, owner.cookie, { testVersionId: versions[0] }, randomUUID());
    assert.equal(planQueueLimit.status, 429);
    assert.equal((await planQueueLimit.json()).code, 'RUN_PENDING_LIMIT');
    await saveExecutionPlan(database, { ...plan, pendingLimit: 2 });
    assert.equal((await call(runs, owner.cookie, { testVersionId: versions[0] }, randomUUID())).status, 202);
    const matchedLimit = await call(runs, owner.cookie, { testVersionId: versions[0] }, randomUUID());
    assert.equal((await matchedLimit.json()).code, 'RUN_MONTHLY_LIMIT');
    const projectLimit = await call(projects, owner.cookie, { name: 'Blocked by plan' });
    assert.equal(projectLimit.status, 429);
    assert.equal((await projectLimit.json()).code, 'PROJECT_LIMIT');
    async function archive(projectId: string, archived: boolean) {
      return fetch(base + projects + '/' + projectId, {
        method: 'PATCH', headers: { origin, cookie: owner.cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ archived }),
      });
    }
    assert.equal((await archive(secondProjectId, true)).status, 200);
    const replacements = await Promise.all(['Replacement A', 'Replacement B'].map((name) =>
      call(projects, owner.cookie, { name })));
    assert.deepEqual(replacements.map(({ status }) => status).sort(), [201, 429]);
    assert.equal((await archive(secondProjectId, false)).status, 429);
    await assignExecutionPlan(database, organizations[0], null);
    const unassigned = await (await call(usageUrl, owner.cookie)).json();
    assert.equal(unassigned.plan, null);
    assert.equal(unassigned.monthly.remaining, 0);
    // The operator's catalog is initialized on a dedicated test database.
    const proposed = ['free', 'indie', 'startup', 'team'];
    const existing = await database.executionPlan.findMany({ where: { slug: { in: proposed } }, select: { slug: true } });
    seededSlugs = proposed.filter((slug) => !existing.some((plan) => plan.slug === slug));
    assert.equal((await initializeExecutionPlans(database, '2')).count, seededSlugs.length);
    assert.equal((await initializeExecutionPlans(database, '3')).count, 0);
    const free = await database.executionPlan.findUniqueOrThrow({ where: { slug: 'free' } });
    assert.deepEqual([free.monthlyLimit, free.projectLimit, free.pendingLimit], [20, 1, 2]);
    assert.equal(await database.executionPlan.findUnique({ where: { slug: 'enterprise' } }), null);

    const feedback = owner.path + '/feedback';
    const feedbackInput = { category: 'BUG', message: 'O relatório esperado não apareceu.', runId: failed.id };
    assert.equal((await call(feedback, outsider.cookie, feedbackInput)).status, 404);
    assert.equal((await call(outsider.path + '/feedback', outsider.cookie, feedbackInput)).status, 404);
    const submitted = await call(feedback, owner.cookie, feedbackInput);
    assert.equal(submitted.status, 201);
    const ownerFeedback = await submitted.json();
    assert.equal(ownerFeedback.runId, failed.id);
    assert.equal(ownerFeedback.reviewedAt, null);

    const notifications = owner.path + '/notifications';
    const firstAlerts = await (await call(notifications, owner.cookie)).json();
    assert.deepEqual(firstAlerts.items.map((item: { kind: string }) => item.kind), ['TEST_FAILED']);
    assert.equal(firstAlerts.items[0].runId, failed.id);
    assert.equal((await call(notifications, outsider.cookie)).status, 404);
    assert.equal((await call(outsider.path + '/notifications/' + failed.id + '/read', outsider.cookie, {})).status, 404);
    assert.equal((await call(notifications + '/' + failed.id + '/read', owner.cookie, {})).status, 204);
    assert.equal((await call(notifications + '/' + failed.id + '/read', owner.cookie, {})).status, 204);
    assert.equal(await database.notificationRead.count({ where: { runId: failed.id } }), 1);
    await database.membership.create({
      data: { organizationId: organizations[0], userId: users[1], role: 'VIEWER' },
    });
    const viewer = await (await call(notifications, outsider.cookie)).json();
    assert.equal(viewer.items[0].readAt, null);
    const read = await (await call(notifications, owner.cookie)).json();
    assert.ok(read.items[0].readAt);
    const viewerBeforeSubmit = await (await call(feedback, outsider.cookie)).json();
    assert.deepEqual(viewerBeforeSubmit.items, []);
    const viewerReport = await call(feedback, outsider.cookie, { category: 'SUGGESTION', message: 'Adicionar filtro de datas.' });
    assert.equal(viewerReport.status, 201);
    const ownerReports = await (await call(feedback, owner.cookie)).json();
    assert.equal(ownerReports.items.length, 2);
    async function review(cookie: string) {
      return fetch(base + feedback + '/' + ownerFeedback.id, {
        method: 'PATCH', headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ reviewed: true }),
      });
    }
    assert.equal((await review(outsider.cookie)).status, 403);
    const reviewed = await review(owner.cookie);
    assert.equal(reviewed.status, 200);
    const reviewedAt = (await reviewed.json()).reviewedAt;
    assert.ok(reviewedAt);
    assert.equal((await (await review(owner.cookie)).json()).reviewedAt, reviewedAt);

    for (const status of ['FAILED', 'INFRASTRUCTURE_ERROR', 'PASSED', 'PASSED'] as const) {
      const attemptId = randomUUID();
      const input = { organizationId: organizations[0], testVersionId: failed.testVersionId, attemptId };
      const { id } = await database.testRun.create({
        data: { ...input, requestKey: randomUUID(), status: 'RUNNING' },
      });
      await publishRunResult(database, { ...input, id }, status, { status });
      await publishRunResult(database, { ...input, id }, status, { status });
    }
    const transitions = await (await call(notifications + '?limit=1', owner.cookie)).json();
    assert.equal(transitions.items[0].kind, 'TEST_RECOVERED');
    assert.ok(transitions.nextCursor);
    const olderAlert = await (await call(notifications + '?cursor=' + transitions.nextCursor, owner.cookie)).json();
    assert.deepEqual(olderAlert.items.map((item: { kind: string }) => item.kind), ['TEST_FAILED']);
  } finally {
    try {
      await stopWorker?.();
      const artifacts = await database.executionArtifact.findMany({
        where: { organizationId: { in: organizations } },
      });
      for (const artifact of artifacts) await store.remove(artifact);
      await database.executionArtifact.deleteMany({ where: { organizationId: { in: organizations } } });
      await database.testRun.deleteMany({ where: { organizationId: { in: organizations } } });
      await database.organization.deleteMany({ where: { id: { in: organizations } } });
      await database.executionPlan.deleteMany({ where: { slug: { in: [planSlug, ...seededSlugs] } } });
      await database.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      store.close();
      await app.close();
      await database.$disconnect();
      await rm(storage, { recursive: true, force: true });
      if (oldMonthlyLimit === undefined) delete process.env.RUN_MONTHLY_LIMIT;
      else process.env.RUN_MONTHLY_LIMIT = oldMonthlyLimit;
      if (oldPendingLimit === undefined) delete process.env.RUN_PENDING_LIMIT;
      else process.env.RUN_PENDING_LIMIT = oldPendingLimit;
      if (oldStorage === undefined) delete process.env.RUN_ARTIFACT_DIR;
      else process.env.RUN_ARTIFACT_DIR = oldStorage;
    }
  }
});
