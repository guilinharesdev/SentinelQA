import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import test from 'node:test';
import { githubPullRequests } from '../apps/api/github-client.js';

test('GitHub pull request lookup uses a repository-scoped installation token', async (context) => {
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const previousId = process.env.GITHUB_APP_CLIENT_ID;
  const previousKey = process.env.GITHUB_APP_PRIVATE_KEY;
  process.env.GITHUB_APP_CLIENT_ID = 'fixture-app';
  process.env.GITHUB_APP_PRIVATE_KEY = privateKey.replaceAll('\n', '\\n');
  context.after(() => {
    if (previousId === undefined) delete process.env.GITHUB_APP_CLIENT_ID;
    else process.env.GITHUB_APP_CLIENT_ID = previousId;
    if (previousKey === undefined) delete process.env.GITHUB_APP_PRIVATE_KEY;
    else process.env.GITHUB_APP_PRIVATE_KEY = previousKey;
  });

  const sha = 'a'.repeat(40);
  let availableRepository = 42;
  const request = context.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    if (url === 'https://api.github.com/app/installations/7/access_tokens') {
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(String(options.body)), {
        repository_ids: [42], permissions: { pull_requests: 'read' },
      });
      const jwt = headers.get('Authorization')?.slice('Bearer '.length);
      assert.ok(jwt);
      const [header, payload, signature] = jwt.split('.');
      assert.equal(JSON.parse(Buffer.from(payload, 'base64url').toString()).iss, 'fixture-app');
      assert.ok(verify('RSA-SHA256', Buffer.from(header + '.' + payload), keys.publicKey, Buffer.from(signature, 'base64url')));
      return Response.json({ token: 'installation-fixture' });
    }
    assert.equal(headers.get('Authorization'), 'Bearer installation-fixture');
    assert.equal(options.redirect, 'error');
    if (url === 'https://api.github.com/installation/repositories?per_page=100') {
      return Response.json({ repositories: [{ id: availableRepository, full_name: 'test-owner/test-repo' }] });
    }
    assert.equal(url, 'https://api.github.com/repos/test-owner/test-repo/commits/' + sha + '/pulls?per_page=30');
    return Response.json([{ number: 3, title: 'Fixture', html_url: 'https://ignored.invalid' }]);
  });
  const association = { installationId: '7', repositoryId: '42', commitSha: sha };
  assert.deepEqual(await githubPullRequests(association), {
    items: [{ number: 3, title: 'Fixture', url: 'https://github.com/test-owner/test-repo/pull/3' }],
  });
  assert.equal(request.mock.callCount(), 3);
  availableRepository = 43;
  await assert.rejects(githubPullRequests(association), { status: 503 });
  assert.equal(request.mock.callCount(), 5);
});
