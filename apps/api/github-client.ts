import { sign } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';

const repositorySchema = z.object({
  id: z.number().int().positive().safe(),
  full_name: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
});
const tokenSchema = z.object({ token: z.string().min(1) });
const pullsSchema = z.array(z.object({
  number: z.number().int().positive().safe(),
  title: z.string(),
}));

function githubUnavailable() {
  return new ServiceUnavailableException('GitHub App is unavailable');
}

async function githubRequest(path: string, token: string, data?: object): Promise<unknown> {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': '2026-03-10',
    'User-Agent': 'SentinelQA',
    ...(data ? { 'Content-Type': 'application/json' } : {}),
  };
  const response = await fetch('https://api.github.com' + path, {
    method: data ? 'POST' : 'GET',
    body: data ? JSON.stringify(data) : undefined,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw githubUnavailable();
  return response.json();
}

function appToken() {
  const issuer = process.env.GITHUB_APP_CLIENT_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
  if (!issuer || !privateKey) throw githubUnavailable();
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = encode({ alg: 'RS256', typ: 'JWT' }) + '.' +
    encode({ iat: now - 60, exp: now + 300, iss: issuer });
  return payload + '.' + sign('RSA-SHA256', Buffer.from(payload), privateKey.replaceAll('\\n', '\n')).toString('base64url');
}

async function repositoryToken(installationId: string, repositoryId: string, permissions: { pull_requests?: 'read'; checks?: 'write' }) {
  const installation = z.coerce.number().int().positive().safe().parse(installationId);
  const repoId = z.coerce.number().int().positive().safe().parse(repositoryId);
  const { token } = tokenSchema.parse(await githubRequest(
    '/app/installations/' + installation + '/access_tokens',
    appToken(),
    { repository_ids: [repoId], permissions },
  ));
  const { repositories } = z.object({ repositories: z.array(repositorySchema) })
    .parse(await githubRequest('/installation/repositories?per_page=100', token));
  const repository = repositories.find((item) => item.id === repoId);
  if (!repository) throw githubUnavailable();
  return { token, repository };
}

export async function githubPullRequests({ installationId, repositoryId, commitSha }: {
  installationId: string; repositoryId: string; commitSha: string;
}) {
  try {
    const sha = z.string().regex(/^[a-f0-9]{40}$/i).parse(commitSha);
    const { token, repository } = await repositoryToken(installationId, repositoryId, { pull_requests: 'read' });
    const pulls = pullsSchema.parse(await githubRequest(
      '/repos/' + repository.full_name + '/commits/' + sha + '/pulls?per_page=30', token,
    ));
    return { items: pulls.map(({ number, title }) => ({
      number, title, url: 'https://github.com/' + repository.full_name + '/pull/' + number,
    })) };
  } catch {
    throw githubUnavailable();
  }
}

const checkSchema = z.object({
  id: z.number().int().positive().safe(),
  external_id: z.string().nullable(),
});
const conclusions = {
  PASSED: 'success',
  FAILED: 'failure',
  TIMED_OUT: 'timed_out',
  INFRASTRUCTURE_ERROR: 'action_required',
} as const;

export async function githubPublishCheck(input: {
  installationId: string; repositoryId: string; commitSha: string; runId: string;
  status: keyof typeof conclusions; finishedAt: Date; detailsUrl: string;
}) {
  try {
    const appId = z.coerce.number().int().positive().safe().parse(process.env.GITHUB_APP_ID);
    const sha = z.string().regex(/^[a-f0-9]{40}$/i).parse(input.commitSha);
    const { token, repository } = await repositoryToken(input.installationId, input.repositoryId, { checks: 'write' });
    const path = '/repos/' + repository.full_name;
    const name = 'SentinelQA';
    const query = new URLSearchParams({ app_id: String(appId), check_name: name, filter: 'all', per_page: '100' });
    const { check_runs, total_count } = z.object({
      check_runs: z.array(checkSchema), total_count: z.number(),
    }).parse(await githubRequest(path + '/commits/' + sha + '/check-runs?' + query, token));
    const existing = check_runs.find((check) => check.external_id === input.runId);
    if (existing) return { id: existing.id };
    if (total_count > check_runs.length) throw githubUnavailable();

    const conclusion = conclusions[input.status];
    return z.object({ id: z.number().int().positive().safe() }).parse(await githubRequest(path + '/check-runs', token, {
      name, head_sha: sha, status: 'completed', conclusion, external_id: input.runId,
      completed_at: input.finishedAt.toISOString(), details_url: input.detailsUrl,
      output: { title: 'Resultado do SentinelQA', summary: 'Consulte o relatório no SentinelQA.' },
    }));
  } catch {
    throw githubUnavailable();
  }
}
