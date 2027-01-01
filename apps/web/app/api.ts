export type User = { id: string; email: string };
export type Membership = {
  organization: { id: string; name: string };
  role: 'OWNER' | 'ADMIN' | 'DEVELOPER' | 'VIEWER';
};
export type ExecutionUsage = {
  plan: { slug: string; name: string; projectLimit: number | null } | null;
  monthly: { limit: number; used: number; remaining: number; resetsAt: string };
  pending: { limit: number; used: number };
};
export type Project = { id: string; name: string; description: string; archivedAt: string | null };
export type TestCase = { id: string; name: string; versions: { id: string }[] };
export type RunStatus = 'QUEUED' | 'RUNNING' | 'PASSED' | 'FAILED' | 'TIMED_OUT' | 'INFRASTRUCTURE_ERROR';
type Observation = string | number | boolean | null;
export type Run = {
  id: string;
  testVersionId: string;
  status: RunStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};
export type RunDetail = Run & {
  githubRun?: { commitSha: string; deploymentId: string } | null;
  screenshotPositions: number[] | null;
  report: {
    name?: string;
    durationMs?: number;
    browserVersion?: string;
    error?: string;
    steps?: {
      position: number;
      step: { action: string };
      status: string;
      durationMs: number;
      expected?: Observation;
      actual?: Observation;
      error?: string;
      screenshot?: string;
    }[];
  } | null;
};
export type Page<T> = { items: T[]; nextCursor: string | null };

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: {
    method?: 'POST' | 'PATCH'; body?: unknown; key?: string; signal?: AbortSignal;
  } = {},
): Promise<T> {
  const response = await fetch('/api/v1' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    method: options.method ?? 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.key ? { 'Idempotency-Key': options.key } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const errors: Record<number, string> = {
      400: 'Revise os dados informados e tente novamente.',
      401: 'E-mail, senha ou sessão inválida.',
      403: 'Você não tem permissão para esta ação.',
      404: 'O item solicitado não foi encontrado.',
      409: 'Já existe um registro com esses dados.',
      422: 'Esse fluxo não está disponível no aplicativo de demonstração.',
      429: 'Limite de solicitações atingido. Tente novamente mais tarde.',
      502: 'A IA não conseguiu gerar um rascunho válido. Você pode editar o roteiro manualmente.',
      503: 'Serviço temporariamente indisponível.',
    };
    if (path === '/health/ready' && response.status === 503) {
      throw new ApiError(503, payload?.code === 'WORKER_UNAVAILABLE'
        ? 'O executor está indisponível. A fila será processada quando ele voltar.'
        : 'Não foi possível consultar a fila no momento.');
    }
    if (path === '/auth/register' && payload?.code === 'INVITE_REQUIRED') {
      throw new ApiError(403, 'Informe o código do convite da alfa.');
    }
    if (path === '/auth/register' && payload?.code === 'INVITE_INVALID') {
      throw new ApiError(403, 'Convite inválido, expirado ou indisponível para este e-mail.');
    }
    if (response.status === 429 && payload?.code === 'PROJECT_LIMIT') {
      throw new ApiError(429, 'O plano atingiu o limite de projetos ativos. Arquive um projeto para liberar espaço.');
    }
    if (response.status === 429 && payload?.code === 'RUN_MONTHLY_LIMIT') {
      throw new ApiError(429, 'A organização atingiu o limite mensal de execuções.');
    }
    if (response.status === 429 && payload?.code === 'RUN_PENDING_LIMIT') {
      throw new ApiError(429, 'A fila da organização está cheia. Aguarde uma execução terminar.');
    }
    if (response.status === 503 && path.endsWith('/test-drafts')) {
      throw new ApiError(503, 'A geração por IA não está configurada. O editor manual está disponível.');
    }
    if (path.endsWith('/failure-analysis')) {
      const failureErrors: Record<number, string> = {
        409: 'Essa execução não tem sinais de falha suficientes para a análise.',
        502: 'A IA não retornou sugestões válidas. Tente novamente.',
        503: 'A análise por IA ainda não foi configurada.',
      };
      if (failureErrors[response.status]) throw new ApiError(response.status, failureErrors[response.status]);
    }
    throw new ApiError(response.status, errors[response.status] ?? 'Não foi possível concluir a solicitação.');
  }
  return payload as T;
}

export const formatDate = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export const labels: Record<RunStatus, string> = {
  QUEUED: 'Na fila',
  RUNNING: 'Em execução',
  PASSED: 'Aprovado',
  FAILED: 'Falhou',
  TIMED_OUT: 'Tempo esgotado',
  INFRASTRUCTURE_ERROR: 'Erro de infraestrutura',
};

export const fixturePlan = JSON.stringify({
  schemaVersion: '1.0',
  name: 'A sessão de estudo exibe o relatório',
  steps: [
    { action: 'navigate', url: '/' },
    { action: 'check', target: { role: 'radio', name: 'Four' } },
    { action: 'click', target: { role: 'button', name: 'Finish session' } },
    { action: 'assertText', target: { testId: 'report-title' }, expected: 'Performance report' },
    { action: 'screenshot' },
  ],
}, null, 2);
