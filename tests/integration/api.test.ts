import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApi } from '../../apps/api/application.js';

test('API persists sessions and test plans and enforces organization membership and roles', async () => {
  assert.ok(process.env.DATABASE_URL, 'Point DATABASE_URL at a migrated test database');
  const origin = 'http://localhost:3001';
  const { app, database } = await createApi(origin, 'test');
  const users: string[] = [];
  const organizations: string[] = [];
  try {
    const server = await app.listen(0, '127.0.0.1');
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1';
    async function call(path: string, options: {
      method?: string; cookie?: string; data?: unknown; origin?: string;
    } = {}) {
      const response = await fetch(base + path, {
        method: options.method ?? 'GET',
        headers: {
          origin: options.origin ?? origin,
          cookie: options.cookie ?? '',
          'content-type': 'application/json',
        },
        body: options.data === undefined ? undefined : JSON.stringify(options.data),
      });
      const cookie = response.headers.get('set-cookie');
      const payload = response.status === 204 ? undefined : await response.json();
      return { status: response.status, cookie, payload };
    }
    const password = 'fixture credentials only';
    async function register() {
      const email = randomUUID() + '@example.test';
      const result = await call('/auth/register', { method: 'POST', data: { email, password } });
      assert.equal(result.status, 201, JSON.stringify(result.payload));
      assert.ok(!('passwordHash' in result.payload));
      assert.match(result.cookie ?? '', /HttpOnly/i);
      assert.match(result.cookie ?? '', /SameSite=Lax/i);
      users.push(result.payload.id);
      return { email, id: result.payload.id as string, cookie: result.cookie!.split(';')[0] };
    }
    async function createOrganization(cookie: string) {
      const result = await call('/organizations', { method: 'POST', cookie, data: { name: 'Study Lab' } });
      assert.equal(result.status, 201, JSON.stringify(result.payload));
      organizations.push(result.payload.id);
      return '/organizations/' + result.payload.id;
    }

    const owner = await register();
    const outsider = await register();
    const org = await createOrganization(owner.cookie);
    const other = await createOrganization(outsider.cookie);
    assert.equal((await call(org + '/projects')).status, 401);
    assert.equal((await call(org + '/projects', { cookie: outsider.cookie })).status, 404);
    const blocked = await call(org + '/projects', {
      method: 'POST', cookie: owner.cookie, origin: 'https://example.test', data: { name: 'Rejected' },
    });
    assert.equal(blocked.status, 403);
    const project = await call(org + '/projects', {
      method: 'POST', cookie: owner.cookie, data: { name: 'Fixture project' },
    });
    assert.equal(project.status, 201, JSON.stringify(project.payload));
    const projectPath = '/projects/' + project.payload.id;
    const testPath = projectPath + '/test-cases';
    assert.equal((await call(other + projectPath, {
      method: 'PATCH', cookie: outsider.cookie, data: { name: 'Rejected' },
    })).status, 404);
    assert.equal((await call(other + testPath, { cookie: outsider.cookie })).status, 404);

    const validPlan = {
      schemaVersion: '1.0', name: 'Fixture smoke test', steps: [{ action: 'navigate', url: '/' }],
    };
    const rejected = await call(org + testPath, {
      method: 'POST', cookie: owner.cookie,
      data: { ...validPlan, steps: [{ action: 'navigate', url: 'https://example.test' }] },
    });
    assert.equal(rejected.status, 400);
    const saved = await call(org + testPath, { method: 'POST', cookie: owner.cookie, data: validPlan });
    assert.equal(saved.status, 201, JSON.stringify(saved.payload));
    assert.deepEqual(saved.payload.versions[0].definition.steps, validPlan.steps);
    const persisted = await call(org + testPath, { cookie: owner.cookie });
    assert.equal(persisted.payload.items[0].id, saved.payload.id);
    await assert.rejects(database.testCase.create({
      data: { organizationId: organizations[1], projectId: project.payload.id, name: 'Rejected' },
    }), { code: 'P2003' });
    await database.membership.create({
      data: { organizationId: organizations[0], userId: outsider.id, role: 'VIEWER' },
    });
    assert.equal((await call(org + testPath, { cookie: outsider.cookie })).status, 200);
    assert.equal((await call(org + testPath, {
      method: 'POST', cookie: outsider.cookie, data: validPlan,
    })).status, 403);
    const archived = await call(org + projectPath, {
      method: 'PATCH', cookie: owner.cookie, data: { archived: true },
    });
    assert.equal(archived.status, 200);
    assert.ok(archived.payload.archivedAt);
    assert.equal((await call(org + testPath, {
      method: 'POST', cookie: owner.cookie, data: validPlan,
    })).status, 404);

    assert.equal((await call('/auth/logout', { method: 'POST', cookie: owner.cookie })).status, 204);
    assert.equal((await call('/users/me', { cookie: owner.cookie })).status, 401);
    const login = await call('/auth/login', { method: 'POST', data: { email: owner.email, password } });
    assert.equal(login.status, 200);
    assert.ok(login.cookie);
  } finally {
    try {
      await database.organization.deleteMany({ where: { id: { in: organizations } } });
      await database.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await app.close();
      await database.$disconnect();
    }
  }
});
