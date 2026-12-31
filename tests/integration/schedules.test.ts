import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createApi } from '../../apps/api/application.js';
import { startRunWorker } from '../../apps/worker/queued-runs.js';
import { createArtifactStore } from '../../packages/shared/artifact-store.js';
import { assignExecutionPlan, saveExecutionPlan } from '../../packages/database/execution-plans.js';
import { dispatchDueSchedules } from '../../packages/database/run-schedules.js';

test('schedules a single occurrence across concurrent dispatchers, then runs it in Chromium', { timeout: 120_000 }, async () => {
  assert.ok(process.env.DATABASE_URL);
  const redis = process.env.REDIS_URL;
  assert.ok(redis);
  const origin = 'http://localhost:3001';
  const { app, database } = await createApi(origin, 'test');
  const users: string[] = [];
  const organizations: string[] = [];
  const planSlug = 'schedule-' + randomUUID().slice(0, 8);
  const store = createArtifactStore();
  let stopWorker: (() => Promise<void>) | undefined;

  try {
    const server = await app.listen(0, '127.0.0.1');
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1';
    async function call(path: string, cookie = '', method = 'GET', data?: unknown) {
      return fetch(base + path, {
        method, headers: { origin, cookie, 'content-type': 'application/json' },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
    }
    async function tenant() {
      const account = await call('/auth/register', '', 'POST', {
        email: randomUUID() + '@example.test', password: 'schedule fixture password',
      });
      assert.equal(account.status, 201);
      users.push((await account.json()).id);
      const cookie = account.headers.get('set-cookie')!.split(';')[0];
      const created = await call('/organizations', cookie, 'POST', { name: 'Schedule fixture' });
      assert.equal(created.status, 201);
      const { id } = await created.json();
      organizations.push(id);
      return { id, cookie, path: '/organizations/' + id };
    }
    const owner = await tenant();
    const outsider = await tenant();
    const project = await call(owner.path + '/projects', owner.cookie, 'POST', { name: 'Study Lab' });
    assert.equal(project.status, 201);
    const { id: projectId } = await project.json();
    const projectPath = '/projects/' + projectId;
    const definition = JSON.parse(await readFile(new URL('../fixtures/passing.json', import.meta.url), 'utf8'));
    const saved = await call(owner.path + projectPath + '/test-cases', owner.cookie, 'POST', {
      ...definition, timeoutMs: 45000,
    });
    assert.equal(saved.status, 201);
    const testVersionId = (await saved.json()).versions[0].id;
    const schedulePath = projectPath + '/schedules';
    const input = { testVersionId, cadence: 'DAILY', startsAt: new Date(Date.now() + 86400000).toISOString() };
    assert.equal((await call(owner.path + schedulePath, outsider.cookie, 'POST', input)).status, 404);
    assert.equal((await call(outsider.path + schedulePath, outsider.cookie, 'POST', input)).status, 404);
    const created = await call(owner.path + schedulePath, owner.cookie, 'POST', input);
    assert.equal(created.status, 201);
    const { id } = await created.json();
    assert.equal((await call(owner.path + schedulePath, owner.cookie, 'POST', input)).status, 409);
    const endpoint = owner.path + schedulePath + '/' + id;
    const paused = await call(endpoint, owner.cookie, 'PATCH', { enabled: false });
    assert.equal(paused.status, 200);
    assert.equal((await paused.json()).enabled, false);
    const due = new Date(Date.now() - 2000);
    await database.runSchedule.update({ where: { id }, data: { nextAt: due } });
    const limits = { monthly: 20, pending: 2 };
    await saveExecutionPlan(database, { slug: planSlug, name: 'Plano de teste', monthlyLimit: 1, pendingLimit: 1 });
    await assignExecutionPlan(database, owner.id, planSlug);
    await dispatchDueSchedules(database, limits);
    assert.equal(await database.testRun.count({ where: { organizationId: owner.id } }), 0);
    const resumed = await call(endpoint, owner.cookie, 'PATCH', { enabled: true });
    assert.equal(resumed.status, 200);
    assert.ok(new Date((await resumed.json()).nextAt).getTime() > Date.now());
    await database.runSchedule.update({ where: { id }, data: { nextAt: due } });
    await Promise.all([dispatchDueSchedules(database, limits), dispatchDueSchedules(database, limits)]);
    const dispatched = await database.runSchedule.findUniqueOrThrow({ where: { id } });
    assert.equal(dispatched.lastOutcome, 'QUEUED');
    assert.equal(dispatched.lastDueAt?.toISOString(), due.toISOString());
    assert.ok(dispatched.lastRunId);
    assert.equal(await database.testRun.count({ where: { organizationId: owner.id } }), 1);
    await database.runSchedule.update({ where: { id }, data: { nextAt: due } });
    await dispatchDueSchedules(database, limits);
    const limited = await database.runSchedule.findUniqueOrThrow({ where: { id } });
    assert.equal(limited.lastOutcome, 'MONTHLY_LIMIT');
    assert.equal(await database.testRun.count({ where: { organizationId: owner.id } }), 1);

    await assignExecutionPlan(database, owner.id, null);
    // Let the normal worker process the admitted scheduled run through Redis.
    stopWorker = await startRunWorker(database, redis);
    const deadline = Date.now() + 65000;
    let status: string;
    do {
      const run = await database.testRun.findUniqueOrThrow({ where: { id: dispatched.lastRunId } });
      status = run.status;
      if (run.finishedAt) break;
      await delay(200);
    } while (Date.now() < deadline);
    assert.equal(status, 'PASSED');

    await database.runSchedule.update({ where: { id }, data: { nextAt: new Date(Date.now() - 1000) } });
    const automaticDeadline = Date.now() + 30000;
    let automaticRun: string | null = null;
    while (Date.now() < automaticDeadline) {
      const current = await database.runSchedule.findUniqueOrThrow({ where: { id } });
      if (current.lastRunId && current.lastRunId !== dispatched.lastRunId) {
        automaticRun = current.lastRunId;
        break;
      }
      await delay(200);
    }
    assert.ok(automaticRun, 'Worker should enqueue the next occurrence automatically');
    await stopWorker();
    stopWorker = undefined;

    assert.equal((await call(owner.path + projectPath, owner.cookie, 'PATCH', { archived: true })).status, 200);
    await database.runSchedule.update({ where: { id }, data: { nextAt: due } });
    await dispatchDueSchedules(database, limits);
    const archived = await database.runSchedule.findUniqueOrThrow({ where: { id } });
    assert.equal(archived.lastOutcome, 'INACTIVE_PROJECT');
    assert.equal(archived.enabled, false);
  } finally {
    try {
      await stopWorker?.();
      const artifacts = await database.executionArtifact.findMany({ where: { organizationId: { in: organizations } } });
      for (const artifact of artifacts) await store.remove(artifact);
      await database.executionArtifact.deleteMany({ where: { organizationId: { in: organizations } } });
      await database.testRun.deleteMany({ where: { organizationId: { in: organizations } } });
      await database.organization.deleteMany({ where: { id: { in: organizations } } });
      await database.executionPlan.deleteMany({ where: { slug: planSlug } });
      await database.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      store.close();
      await app.close();
      await database.$disconnect();
    }
  }
});
