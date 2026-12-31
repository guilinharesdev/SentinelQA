import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApi } from '../../apps/api/application.js';
import { issueInvite, revokeInvite } from '../../packages/database/alpha-invites.js';

test('requires email-bound invitations and consumes each invite once, atomically', async () => {
  assert.ok(process.env.DATABASE_URL);
  const oldMode = process.env.ALPHA_INVITE_ONLY;
  process.env.ALPHA_INVITE_ONLY = 'true';
  const origin = 'http://127.0.0.1:3000';
  const { app, database } = await createApi(origin, 'test');
  const email = randomUUID() + '@example.test';
  const other = randomUUID() + '@example.test';
  const password = 'alpha fixture credentials';
  try {
    const server = await app.listen(0, '127.0.0.1');
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1/auth';
    async function post(path: string, body: unknown) {
      return fetch(base + path, {
        method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
    }

    assert.deepEqual(await (await fetch(base + '/registration')).json(), { inviteRequired: true });
    const missing = await post('/register', { email, password });
    assert.equal(missing.status, 403);
    assert.equal((await missing.json()).code, 'INVITE_REQUIRED');
    const invitation = await issueInvite(database, email.toUpperCase(), '48');
    assert.equal(invitation.email, email);
    const stored = await database.alphaInvite.findUniqueOrThrow({ where: { id: invitation.id } });
    assert.notEqual(stored.digest, invitation.code);
    const wrongEmail = await post('/register', { email: other, password, invite: invitation.code });
    assert.equal((await wrongEmail.json()).code, 'INVITE_INVALID');

    const expired = await issueInvite(database, email, '48');
    await database.alphaInvite.update({ where: { id: expired.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await post('/register', { email, password, invite: expired.code })).status, 403);
    const revoked = await issueInvite(database, email, '48');
    assert.equal((await revokeInvite(database, revoked.id)).count, 1);
    assert.equal((await post('/register', { email, password, invite: revoked.code })).status, 403);

    const payload = { email, password, invite: invitation.code };
    const requests = await Promise.all([post('/register', payload), post('/register', payload)]);
    assert.deepEqual(requests.map(({ status }) => status).sort(), [201, 403]);
    assert.equal(await database.user.count({ where: { email } }), 1);
    assert.ok((await database.alphaInvite.findUniqueOrThrow({ where: { id: invitation.id } })).consumedAt);
    assert.equal((await post('/register', payload)).status, 403);

    const spare = await issueInvite(database, email, '24');
    assert.equal((await post('/register', { email, password, invite: spare.code })).status, 409);
    assert.equal((await database.alphaInvite.findUniqueOrThrow({ where: { id: spare.id } })).consumedAt, null);
    assert.equal((await post('/login', { email, password })).status, 200);
  } finally {
    try {
      await database.alphaInvite.deleteMany({ where: { email } });
      await database.user.deleteMany({ where: { email: { in: [email, other] } } });
    } finally {
      await app.close();
      await database.$disconnect();
      if (oldMode === undefined) delete process.env.ALPHA_INVITE_ONLY;
      else process.env.ALPHA_INVITE_ONLY = oldMode;
    }
  }
});
