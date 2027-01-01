'use client';

import {
  Activity, Bell, MessageSquare, ArrowDownRight, ArrowRight, CircleAlert, ClipboardList, FlaskConical, FolderOpen,
  LayoutDashboard, LogOut, Plus, ScanLine, Terminal, Timer, X,
} from 'lucide-react';
import { BillingCheckout } from './billing-checkout';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  api, ApiError, fixturePlan, formatDate, labels,
  type ExecutionUsage, type Membership, type Page, type Project, type Run, type RunDetail, type TestCase, type User,
} from './api';

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Algo deu errado. Tente novamente.';
}

function useResource<T>(path: string | null, revision = 0, pollMs = 0) {
  const [state, setState] = useState<{ path: string; value?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let next: ReturnType<typeof setTimeout>;
    async function request(endpoint: string) {
      try {
        const value = await api<T>(endpoint, { signal: controller.signal });
        if (!controller.signal.aborted) setState({ path: endpoint, value });
      } catch (error) {
        if (!controller.signal.aborted) setState({ path: endpoint, error: message(error) });
      }
      if (pollMs && !controller.signal.aborted) next = setTimeout(() => void request(endpoint), pollMs);
    }
    void request(path);
    return () => {
      controller.abort();
      clearTimeout(next);
    };
  }, [path, revision, pollMs]);
  return state?.path === path ? state : undefined;
}

function Brand({ href }: { href?: string }) {
  const mark = <><ScanLine size={21} aria-hidden="true" /><span>Sentinel<span className="brand-qa">QA</span></span></>;
  return href ? <a className="brand" href={href}>{mark}</a> : <div className="brand">{mark}</div>;
}

function ErrorLine({ children }: { children?: ReactNode }) {
  return children ? <p className="error" role="alert"><CircleAlert size={16} aria-hidden="true" />{children}</p> : null;
}

function Auth({ onAuthenticated, initialRegister, publicHref }: {
  onAuthenticated: (user: User) => void; initialRegister: boolean; publicHref?: string;
}) {
  const [register, setRegister] = useState(initialRegister);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [registrationRetry, setRegistrationRetry] = useState(0);
  const registration = useResource<{ inviteRequired: boolean }>(
    register ? '/auth/registration' : null, registrationRetry,
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    try {
      onAuthenticated(await api<User>(register ? '/auth/register' : '/auth/login', { method: 'POST', body: values }));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setPending(false);
    }
  }
  return <main className="auth-shell">
    <Brand href={publicHref} />
    <section className="auth-panel">
      <h1>{register ? 'Crie sua conta' : 'Entre no SentinelQA'}</h1>
      <p>Execute testes no navegador e confira as evidências.</p>
      <form onSubmit={submit} className="form">
        <label>Email<input name="email" type="email" required autoComplete="email" maxLength={254} /></label>
        <label>Senha<input name="password" type="password" required minLength={12} maxLength={128}
          autoComplete={register ? 'new-password' : 'current-password'} /></label>
        {register && <span className="field-help">Use pelo menos 12 caracteres.</span>}
        {registration?.value?.inviteRequired && <label>Código do convite
          <input name="invite" required minLength={64} maxLength={64} pattern="[0-9a-fA-F]{64}"
            autoComplete="off" spellCheck={false} />
          <span className="field-help">Use o mesmo e-mail para o qual o convite foi emitido.</span>
        </label>}
        {register && !registration && <p role="status">Carregando requisitos do cadastro…</p>}
        <ErrorLine>{error || registration?.error}</ErrorLine>
        {register && registration?.error && <button type="button"
          onClick={() => setRegistrationRetry((value) => value + 1)}>Recarregar requisitos</button>}
        <button className="primary" disabled={pending || (register && !registration?.value)}>{pending ? 'Aguarde…' : register ? 'Criar conta' : 'Entrar'}<ArrowRight size={16} /></button>
      </form>
      <button className="text-button" disabled={pending} onClick={() => { setRegister(!register); setError(''); }}>
        {register ? 'Já tem uma conta? Entre' : 'Primeira vez no SentinelQA? Crie uma conta'}
      </button>
    </section>
    <p className="auth-tagline">Teste antes de publicar.</p>
  </main>;
}

export function Dashboard({ initialRegister = false, publicHref, stripeTestKey }: { initialRegister?: boolean; publicHref?: string; stripeTestKey?: string } = {}) {
  const [user, setUser] = useState<User | null | undefined>();
  const [sessionError, setSessionError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api<User>('/users/me', { signal: controller.signal }).then(setUser).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) setUser(null);
      else setSessionError(message(error));
    });
    return () => controller.abort();
  }, [retry]);
  if (user === undefined) return <main className="auth-shell"><Brand href={publicHref} /><section className="auth-panel">
    {sessionError ? <><ErrorLine>{sessionError}</ErrorLine><button onClick={() => { setSessionError(''); setRetry(retry + 1); }}>Tentar novamente</button></>
      : <p role="status">Carregando painel…</p>}
  </section></main>;
  if (user === null) return <Auth onAuthenticated={setUser} initialRegister={initialRegister} publicHref={publicHref} />;
  return <Workspace user={user} onLogout={() => setUser(null)} publicHref={publicHref} stripeTestKey={stripeTestKey} />;
}

const sections = [
  { label: 'Visão geral', icon: LayoutDashboard },
  { label: 'Projetos', icon: FolderOpen },
  { label: 'Execuções', icon: Activity },
  { label: 'Notificações', icon: Bell },
  { label: 'Feedback', icon: MessageSquare },
] as const;
type Section = typeof sections[number]['label'];

function Workspace({ user, onLogout, publicHref, stripeTestKey }: { user: User; onLogout: () => void; publicHref?: string; stripeTestKey?: string }) {
  const [revision, setRevision] = useState(0);
  const [organizationId, setOrganizationId] = useState('');
  const [section, setSection] = useState<Section>('Visão geral');
  const [reportLink, setReportLink] = useState<{ org: string; run: string }>();
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const org = query.get('org');
    const run = query.get('run');
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    if (org && run && uuid.test(org) && uuid.test(run)) {
      setOrganizationId(org);
      setReportLink({ org, run });
      setSection('Execuções');
    }
  }, []);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const memberships = useResource<Page<Membership>>('/organizations?limit=100', revision);
  const items = memberships?.value?.items ?? [];
  const active = items.find(({ organization }) => organization.id === organizationId) ?? items[0];

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const result = await api<{ id: string }>('/organizations', { method: 'POST', body: values });
      setOrganizationId(result.id);
      setRevision(revision + 1);
      setCreating(false);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
      onLogout();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  return <div className="workspace">
    <aside className="sidebar">
      <Brand href={publicHref} />
      <nav aria-label="Navegação do painel">
        {sections.map(({ label, icon: Icon }) => <button key={label} className={label === section ? 'active' : ''}
          aria-current={label === section ? 'page' : undefined} onClick={() => setSection(label)}>
          <Icon size={17} aria-hidden="true" /> {label}
        </button>)}
      </nav>
      <div className="sidebar-footer"><FlaskConical size={16} aria-hidden="true" /> Ambiente de demonstração</div>
    </aside>
    <div className="workspace-body">
      <header className="topbar">
        <div className="org-switch">
          <label className="sr-only" htmlFor="organization">Organização</label>
          <select id="organization" value={active?.organization.id ?? ''} disabled={!items.length}
            onChange={(event) => { setReportLink(undefined); setOrganizationId(event.target.value); }}>
            {!items.length && <option value="">Nenhuma organização</option>}
            {items.map(({ organization }) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
          </select>
          <button aria-label="Nova organização" title="Nova organização" onClick={() => setCreating(!creating)}><Plus size={17} /></button>
        </div>
        <div className="account"><span>{user.email}</span><button disabled={busy} onClick={() => void logout()}><LogOut size={16} /> Sair</button></div>
      </header>
      <main className="content">
        {!creating && <ErrorLine>{error}</ErrorLine>}
        <ErrorLine>{memberships?.error}</ErrorLine>
        {!memberships && <p role="status">Carregando organizações…</p>}
        {(creating || (memberships?.value && !active)) && <section className="panel create-panel">
          <h1>Crie uma organização</h1>
          <form className="form" onSubmit={createOrganization}>
            <label>Nome da organização<input name="name" required maxLength={120} autoFocus /></label>
            <ErrorLine>{error}</ErrorLine>
            <div className="actions"><button className="primary" disabled={busy}>Criar organização</button>
              {active && <button type="button" onClick={() => setCreating(false)}>Cancelar</button>}</div>
          </form>
        </section>}
        {active && <OrganizationView key={active.organization.id} membership={active} stripeTestKey={stripeTestKey} linkedRunId={reportLink?.org === active.organization.id ? reportLink.run : undefined} section={section} navigate={setSection} />}
      </main>
    </div>
  </div>;
}

function Status({ status }: { status: Run['status'] }) {
  return <span className={'status status-' + status.toLowerCase()}><span aria-hidden="true" />{labels[status]}</span>;
}

function RunTable({ runs, onSelect }: { runs: Run[]; onSelect: (id: string) => void }) {
  if (!runs.length) return <p className="empty">Nenhuma execução. Abra um projeto e execute um teste salvo para ver os resultados.</p>;
  return <div className="table-scroll"><table>
    <thead><tr><th>Execução</th><th>Status</th><th>Solicitada em</th><th><span className="sr-only">Detalhes</span></th></tr></thead>
    <tbody>{runs.map((run) => <tr key={run.id}>
      <td><button className="table-link" onClick={() => onSelect(run.id)}>{run.id.slice(0, 8)}</button></td>
      <td><Status status={run.status} /></td><td>{formatDate(run.createdAt)}</td>
      <td><button className="table-link" aria-label={'Abrir execução ' + run.id} onClick={() => onSelect(run.id)}><ArrowRight size={16} /></button></td>
    </tr>)}</tbody>
  </table></div>;
}

function OrganizationView({ membership, section, navigate, stripeTestKey, linkedRunId }: {
  membership: Membership; stripeTestKey?: string; linkedRunId?: string; section: Section; navigate: (section: Section) => void;
}) {
  const path = '/organizations/' + membership.organization.id;
  const canManage = ['OWNER', 'ADMIN'].includes(membership.role);
  const canWrite = membership.role !== 'VIEWER';
  const [revision, setRevision] = useState(0);
  const [projectId, setProjectId] = useState('');
  const [openProjectForm, setOpenProjectForm] = useState(false);
  const [runId, setRunId] = useState(linkedRunId ?? '');
  const [feedbackRunId, setFeedbackRunId] = useState('');
  const [cursor, setCursor] = useState<string>();
  const projects = useResource<Page<Project>>(path + '/projects?limit=100', revision);
  const usage = useResource<ExecutionUsage>(section === 'Visão geral' ? path + '/usage' : null, revision, 10000);
  const readiness = useResource<{ status: 'ok' }>(section === 'Visão geral' ? '/health/ready' : null, 0, 10000);
  const recent = useResource<Page<Run>>(path + '/test-runs?limit=25', revision, 2500);
  const older = useResource<Page<Run>>(cursor ? path + '/test-runs?limit=25&cursor=' + cursor : null, revision);
  const project = projects?.value?.items.find(({ id }) => id === projectId);
  const recentRuns = recent?.value?.items ?? [];
  const history = cursor ? older : recent;
  const firstProject = projects?.value?.items.find((item) => !item.archivedAt);
  const passed = recentRuns.filter(({ status }) => status === 'PASSED').length;
  const failed = recentRuns.filter(({ status }) => status === 'FAILED').length;
  const rate = passed + failed > 0 ? Math.round((passed / (passed + failed)) * 100) + '%' : '—';
  function openRun(id: string) {
    setRunId(id);
    setCursor(undefined);
    setRevision((value) => value + 1);
    navigate('Execuções');
  }
  const refresh = () => setRevision((value) => value + 1);

  return <>
    <div className="page-heading">
      <div><h1>{section}</h1><p>{section === 'Visão geral' ? 'Acompanhe os resultados e confira as últimas evidências.' :
        section === 'Projetos' ? 'Gerencie seus projetos e roteiros de teste.' :
        section === 'Execuções' ? 'Consulte a fila, os resultados e as capturas do navegador.' :
        section === 'Notificações' ? 'Acompanhe falhas e recuperações dos testes da organização.' :
        'Compartilhe problemas e sugestões sobre a alfa do SentinelQA.'}</p></div>
      {section === 'Visão geral' && <button className="primary" onClick={() => navigate('Projetos')}>Abrir projetos <ArrowRight size={16} /></button>}
    </div>
    {section === 'Visão geral' && <>
      {canWrite && projects?.value && !projects.error && recent?.value && !recent.error && !recentRuns.length && (firstProject || canManage) && <section className="panel" aria-labelledby="first-run-heading">
          <div className="panel-heading">
            <div>
              <h2 id="first-run-heading">Seu primeiro teste</h2>
              <p>Use o roteiro pronto do Study Lab. Depois de executar, abra o relatório para ver as verificações e a captura.</p>
            </div>
            <button className="primary" onClick={() => {
              setProjectId(firstProject?.id ?? '');
              setOpenProjectForm(!firstProject);
              navigate('Projetos');
            }}>{firstProject ? 'Abrir projeto para testar' : 'Começar com um projeto'} <ArrowRight size={16} /></button>
          </div>
        </section>}
      <div className="metrics">
        <Metric label="Projetos" value={projects?.value ? projects.value.items.length + (projects.value.nextCursor ? '+' : '') : '—'} icon={<FolderOpen size={17} />} />
        <Metric label="Execuções recentes" value={recent?.value ? recentRuns.length : '—'} icon={<Activity size={17} />} />
        <Metric label="Taxa de aprovação" value={rate} icon={<ArrowDownRight size={17} />} />
        <Metric label="Testes com falha" value={recent?.value ? failed : '—'} icon={<CircleAlert size={17} />} />
      </div>
      <ErrorLine>{projects?.error}</ErrorLine>
      {membership.role === 'OWNER' && stripeTestKey && stripeTestKey.startsWith('pk_test_') && <BillingCheckout path={path} publishableKey={stripeTestKey} />}
      <section className="panel" aria-label="Uso da organização">
        <div className="panel-heading"><div><h2>Uso da organização</h2>
          <p>{usage?.value?.plan ? 'Plano: ' + usage.value.plan.name : 'Uma execução conta ao entrar na fila.'}</p></div>
          {readiness?.value && <span className="queue-ready">Fila conectada</span>}</div>
        <ErrorLine>{readiness?.error}</ErrorLine>
        <ErrorLine>{usage?.error}</ErrorLine>
        {usage?.value ? <div className="panel-footer usage-summary">
          <div><strong>{usage.value.monthly.used} de {usage.value.monthly.limit} execuções</strong>
            <p>Renova em {new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'UTC' })
              .format(new Date(usage.value.monthly.resetsAt))}, às 00:00 UTC.</p></div>
          <p>{usage.value.pending.used} de {usage.value.pending.limit} em fila ou em execução</p>
          {usage.value.plan?.projectLimit != null && <p>Até {usage.value.plan.projectLimit} projetos ativos no plano</p>}
        </div> : !usage?.error && <p className="empty" role="status">Carregando uso…</p>}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Execuções recentes</h2><p>Últimas 25 execuções. A taxa considera testes aprovados e com falha.</p></div>
          <button onClick={() => navigate('Execuções')}>Ver histórico <ArrowRight size={15} /></button></div>
        <ErrorLine>{recent?.error}</ErrorLine>
        {recent?.value ? <RunTable runs={recentRuns.slice(0, 6)} onSelect={openRun} /> : !recent?.error && <p className="empty" role="status">Carregando execuções…</p>}
      </section>
    </>}
    {section === 'Projetos' && <>
      <Projects path={path} data={projects} selected={projectId} select={setProjectId} initiallyCreating={openProjectForm} onCloseCreate={() => setOpenProjectForm(false)} canManage={canManage} refresh={refresh} />
      {project && <ProjectTests key={project.id} path={path} project={project} canWrite={canWrite} canBindGitHub={membership.role === 'OWNER'}
        canManage={canManage} refresh={refresh} openRun={openRun} />}
    </>}
    {section === 'Notificações' && <NotificationFeed path={path} openRun={openRun} />}
    {section === 'Feedback' && <FeedbackPanel path={path} recentRuns={recentRuns} initialRunId={feedbackRunId}
      canManage={canManage} clearLinkedRun={() => setFeedbackRunId('')} openRun={openRun} />}
    {section === 'Execuções' && <>
      {runId && <Report key={runId} path={path} runId={runId} canAnalyze={canWrite} canPublishCheck={canManage} onFeedback={() => {
        setFeedbackRunId(runId);
        navigate('Feedback');
      }} close={() => setRunId('')} />}
      <section className="panel">
        <div className="panel-heading"><div><h2>Histórico de execuções</h2><p>Solicitações mais recentes primeiro.</p></div>
          {cursor && <button onClick={() => setCursor(undefined)}>Voltar às recentes</button>}</div>
        <ErrorLine>{history?.error}</ErrorLine>
        {history?.value ? <RunTable runs={history.value.items} onSelect={openRun} /> : !history?.error && <p className="empty" role="status">Carregando execuções…</p>}
        {history?.value?.nextCursor && <div className="panel-footer"><button onClick={() => setCursor(history.value?.nextCursor ?? undefined)}>Execuções anteriores <ArrowRight size={15} /></button></div>}
      </section>
    </>}
  </>;
}

type FeedbackItem = {
  id: string;
  category: 'BUG' | 'SUGGESTION' | 'OTHER';
  message: string;
  runId: string | null;
  createdAt: string;
  reviewedAt: string | null;
};

const feedbackCategories = { BUG: 'Problema', SUGGESTION: 'Sugestão', OTHER: 'Outro' };

function FeedbackPanel({ path, recentRuns, initialRunId, canManage, clearLinkedRun, openRun }: {
  path: string; recentRuns: Run[]; initialRunId: string; canManage: boolean;
  clearLinkedRun: () => void; openRun: (id: string) => void;
}) {
  const [cursor, setCursor] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [runId, setRunId] = useState(initialRunId);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const endpoint = path + '/feedback';
  const page = useResource<Page<FeedbackItem>>(endpoint + '?limit=25' + (cursor ? '&cursor=' + cursor : ''), revision);

  async function perform(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await task();
      setRevision((value) => value + 1);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void perform(async () => {
      await api(endpoint, { method: 'POST', body: {
        category: fields.get('category'), message: fields.get('message'), runId: runId || undefined,
      } });
      form.reset();
      setRunId('');
      clearLinkedRun();
      setCursor(undefined);
      setSuccess('Feedback enviado.');
    });
  }

  return <>
    <section className="panel" aria-label="Enviar feedback">
      <div className="panel-heading"><div><h2>Enviar feedback</h2>
        <p>Se ajudar a explicar o problema, vincule uma execução. Evite incluir dados pessoais ou segredos.</p></div></div>
      <form className="form embedded" onSubmit={submit}>
        <label>Categoria<select name="category">
          {Object.entries(feedbackCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Mensagem<textarea name="message" minLength={10} maxLength={2000} rows={4} required /></label>
        <label>Execução vinculada<select value={runId} onChange={(event) => setRunId(event.target.value)}>
          <option value="">Nenhuma execução</option>
          {runId && !recentRuns.some((run) => run.id === runId) && <option value={runId}>{runId.slice(0, 8)}</option>}
          {recentRuns.map((run) => <option key={run.id} value={run.id}>
            {run.id.slice(0, 8)} · {labels[run.status]}
          </option>)}
        </select></label>
        <button className="primary" disabled={busy}>Enviar feedback</button>
        {success && <p role="status">{success}</p>}
      </form>
    </section>
    <section className="panel" aria-label="Relatos">
      <div className="panel-heading"><div><h2>{canManage ? 'Relatos da organização' : 'Seus relatos'}</h2></div>
        {cursor && <button onClick={() => setCursor(undefined)}>Voltar aos recentes</button>}</div>
      <ErrorLine>{error || page?.error}</ErrorLine>
      {!page && <p className="empty" role="status">Carregando relatos…</p>}
      {page?.value?.items.length === 0 && <p className="empty">Nenhum relato enviado.</p>}
      {page?.value?.items.length ? <ul className="notification-list feedback-list">{page.value.items.map((item) => <li key={item.id}>
        <div><strong>{feedbackCategories[item.category]}</strong>
          <p>{item.message}</p><small>{formatDate(item.createdAt)} · {item.reviewedAt ? 'Revisado' : 'Recebido'}</small></div>
        <div className="actions">
          {item.runId && <button onClick={() => openRun(item.runId!)}>Ver execução <ArrowRight size={15} /></button>}
          {canManage && !item.reviewedAt && <button disabled={busy} onClick={() => void perform(async () => {
            await api(endpoint + '/' + item.id, { method: 'PATCH', body: { reviewed: true } });
          })}>Marcar como revisado</button>}
        </div>
      </li>)}</ul> : null}
      {page?.value?.nextCursor && <div className="panel-footer"><button
        onClick={() => setCursor(page.value?.nextCursor ?? undefined)}>Relatos anteriores</button></div>}
    </section>
  </>;
}

type RunNotification = {
  runId: string;
  kind: 'TEST_FAILED' | 'TEST_RECOVERED';
  createdAt: string;
  testName: string;
  readAt: string | null;
};

function NotificationFeed({ path, openRun }: { path: string; openRun: (runId: string) => void }) {
  const [cursor, setCursor] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string>();
  const endpoint = path + '/notifications';
  const page = useResource<Page<RunNotification>>(
    endpoint + '?limit=25' + (cursor ? '&cursor=' + cursor : ''), revision, cursor ? 0 : 5000,
  );

  async function markRead(item: RunNotification) {
    setError('');
    setPending(item.runId);
    try {
      await api(endpoint + '/' + item.runId + '/read', { method: 'POST' });
      setRevision((value) => value + 1);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setPending(undefined);
    }
  }

  return <section className="panel" aria-label="Avisos da organização">
    <div className="panel-heading"><div><h2>Avisos da organização</h2><p>Mais recentes primeiro.</p></div>
      {cursor && <button onClick={() => setCursor(undefined)}>Voltar aos recentes</button>}</div>
    <ErrorLine>{error || page?.error}</ErrorLine>
    {!page && <p className="empty" role="status">Carregando notificações…</p>}
    {page?.value?.items.length === 0 && <p className="empty">Nenhuma notificação nesta organização.</p>}
    {page?.value?.items.length ? <ul className="notification-list">{page.value.items.map((item) => <li key={item.runId}>
      <div>
        <strong>{item.kind === 'TEST_FAILED' ? 'Teste falhou' : 'Teste voltou a passar'}</strong>
        <p>{item.testName}</p><small>{formatDate(item.createdAt)} · {item.readAt ? 'Lida' : 'Não lida'}</small>
      </div>
      <div className="actions">
        {!item.readAt && <button disabled={!!pending} onClick={() => void markRead(item)}>Marcar como lida</button>}
        <button onClick={() => openRun(item.runId)}>Ver execução <ArrowRight size={15} /></button>
      </div>
    </li>)}</ul> : null}
    {page?.value?.nextCursor && <div className="panel-footer"><button
      onClick={() => setCursor(page.value?.nextCursor ?? undefined)}>Notificações anteriores</button></div>}
  </section>;
}

function Metric({ label, value, icon }: { label: string; value: string | number; icon: ReactNode }) {
  return <div className="metric"><div>{label}<span aria-hidden="true">{icon}</span></div><strong>{value}</strong></div>;
}

function Projects({ path, data, selected, select, canManage, refresh, initiallyCreating, onCloseCreate }: {
  path: string; data?: { value?: Page<Project>; error?: string }; selected: string;
  select: (id: string) => void; canManage: boolean; refresh: () => void;
  initiallyCreating: boolean; onCloseCreate: () => void;
}) {
  const [creating, setCreating] = useState(initiallyCreating);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function closeCreate() {
    setCreating(false);
    onCloseCreate();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const project = await api<Project>(path + '/projects', { method: 'POST', body: values });
      select(project.id);
      refresh();
      closeCreate();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return <section className="panel">
    <div className="panel-heading"><div><h2>Lista de projetos</h2><p>Escolha um projeto para ver seus roteiros de teste.</p></div>
      {canManage && <button className="primary" aria-expanded={creating} onClick={() => creating ? closeCreate() : setCreating(true)}><Plus size={16} /> Novo projeto</button>}</div>
    <ErrorLine>{data?.error}</ErrorLine>
    {creating && <form className="form embedded" onSubmit={submit}>
      <label>Nome do projeto<input name="name" required maxLength={120} /></label>
      <label>Descrição<input name="description" maxLength={1000} /></label>
      <ErrorLine>{error}</ErrorLine>
      <div className="actions"><button className="primary" disabled={busy}>Criar projeto</button>
        <button type="button" onClick={closeCreate}>Cancelar</button></div>
    </form>}
    {data?.value ? data.value.items.length ?
      <ul className="project-list">{data.value.items.map((project) => <li key={project.id}><button
        aria-pressed={project.id === selected} onClick={() => select(project.id)}>
        <FolderOpen size={17} /><span><strong>{project.name}</strong>{project.description && <small>{project.description}</small>}</span>
        {project.archivedAt && <small>Arquivado</small>}<ArrowRight size={15} /></button></li>)}</ul>
      : <p className="empty">Nenhum projeto cadastrado.</p>
      : !data?.error && <p className="empty" role="status">Carregando projetos…</p>}
  </section>;
}

type ProjectSchedule = {
  id: string; testVersionId: string; enabled: boolean; nextAt: string;
  cadence: 'HOURLY' | 'DAILY' | 'WEEKLY';
  lastDueAt: string | null;
  lastOutcome: 'QUEUED' | 'MONTHLY_LIMIT' | 'PENDING_LIMIT' | 'INACTIVE_PROJECT' | null;
  lastRunId: string | null;
};

const cadenceLabels = { HOURLY: 'A cada hora', DAILY: 'Diário', WEEKLY: 'Semanal' };
const outcomeLabels = {
  QUEUED: 'Enviada para a fila', MONTHLY_LIMIT: 'Pulada por limite mensal',
  PENDING_LIMIT: 'Pulada por fila cheia', INACTIVE_PROJECT: 'Pausado por projeto arquivado',
};

function ScheduleControls({ endpoint, versionId, existing, canManage, archived, refresh, openRun }: {
  endpoint: string; versionId: string; existing?: ProjectSchedule;
  canManage: boolean; archived: boolean; refresh: () => void; openRun: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  async function change(method: 'POST' | 'PATCH', body: unknown) {
    setWorking(true);
    setError('');
    try {
      await api(endpoint + (method === 'PATCH' ? '/' + existing?.id : ''), { method, body });
      setEditing(false);
      refresh();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setWorking(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const startsAt = new Date(String(fields.get('startsAt')) + 'Z');
    if (!Number.isFinite(startsAt.getTime()) || startsAt <= new Date()) {
      setError('Informe uma data e um horário UTC no futuro.');
      return;
    }
    void change('POST', { testVersionId: versionId, cadence: fields.get('cadence'), startsAt: startsAt.toISOString() });
  }

  if (!existing && (!canManage || archived)) return null;
  return <div className="schedule-controls">
    {existing ? <>
      <p><strong>{cadenceLabels[existing.cadence]}</strong>
        {' · '}{existing.enabled ? 'Próxima execução ' +
          new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' })
            .format(new Date(existing.nextAt)) + ' UTC' : 'Agendamento pausado'}</p>
      {existing.lastOutcome && <p>Última ocorrência: {outcomeLabels[existing.lastOutcome]}</p>}
      <div className="actions">
        {canManage && (existing.enabled || !archived) && <button type="button" disabled={working}
          onClick={() => void change('PATCH', { enabled: !existing.enabled })}>
          {existing.enabled ? 'Pausar agendamento' : 'Retomar agendamento'}
        </button>}
        {existing.lastRunId && <button type="button" onClick={() => openRun(existing.lastRunId!)}>Ver última execução</button>}
      </div>
    </> : <>
      <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>Agendar teste</button>
      {editing && <form className="form" onSubmit={submit}>
        <label>Frequência<select name="cadence" defaultValue="DAILY">
          {Object.entries(cadenceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Primeira execução (UTC)<input type="datetime-local" name="startsAt" required /></label>
        <button disabled={working}>Salvar agendamento</button>
      </form>}
    </>}
    <ErrorLine>{error}</ErrorLine>
  </div>;
}

type RepositoryBinding = {
  id: string;
  repository: string;
  environment: string;
  enabled: boolean;
  testVersionId: string | null;
};

function GitHubBindingForm({ binding, endpoint, tests, onSaved }: {
  binding: RepositoryBinding; endpoint: string; tests: TestCase[]; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(enabled: boolean, testVersionId?: string) {
    setBusy(true);
    setError('');
    try {
      await api(endpoint + '/' + binding.id, { method: 'PATCH', body: { enabled, testVersionId } });
      onSaved();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const version = new FormData(event.currentTarget).get('version');
    if (typeof version === 'string' && version) void save(true, version);
  }
  return <form className="form" onSubmit={submit}>
    <div><strong>{binding.repository}</strong><p>{binding.environment} · {binding.enabled ? 'Ativo' : 'Pausado'}</p></div>
    <label>Roteiro para o deploy<select name="version" required defaultValue="">
      <option value="" disabled>Selecione um roteiro deste projeto</option>
      {tests.flatMap((item) => item.versions.slice(0, 1).map(({ id }) => <option key={id} value={id}>
        {item.name}{id === binding.testVersionId ? ' (vinculado)' : ''}
      </option>))}
    </select></label>
    <div className="actions">
      <button className="primary" disabled={busy || !tests.some((item) => item.versions.length)}>Vincular roteiro</button>
      {binding.enabled && <button type="button" disabled={busy} onClick={() => void save(false)}>Pausar gatilho</button>}
      {!binding.enabled && binding.testVersionId && <button type="button" disabled={busy} onClick={() => void save(true)}>Retomar gatilho</button>}
    </div>
    <ErrorLine>{error}</ErrorLine>
  </form>;
}

function GitHubBindingsPanel({ path, tests }: { path: string; tests: TestCase[] }) {
  const [revision, setRevision] = useState(0);
  const endpoint = path + '/integrations/github/bindings';
  const result = useResource<{ items: RepositoryBinding[] }>(endpoint, revision);
  if (!result?.error && !result?.value?.items.length) return null;
  return <section className="panel" aria-label="Vínculos com GitHub">
    <div className="panel-heading"><div><h2>Vínculos com GitHub</h2>
      <p>Escolha qual roteiro do Study Lab executar após um deploy bem-sucedido.</p></div></div>
    <ErrorLine>{result?.error}</ErrorLine>
    <div className="panel-footer">
      {result?.value?.items.map((binding) => <GitHubBindingForm
        key={binding.id + ':' + binding.enabled + ':' + binding.testVersionId} binding={binding}
        endpoint={endpoint} tests={tests} onSaved={() => setRevision((value) => value + 1)} />)}
    </div>
  </section>;
}

function ProjectTests({ path, project, canWrite, canManage, canBindGitHub, refresh, openRun }: {
  path: string; project: Project; canWrite: boolean; canManage: boolean; canBindGitHub: boolean; refresh: () => void; openRun: (id: string) => void;
}) {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [definition, setDefinition] = useState(fixturePlan);
  const [instruction, setInstruction] = useState('');
  const [draftReady, setDraftReady] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [request, setRequest] = useState<{ version: string; key: string }>();
  const projectPath = path + '/projects/' + project.id;
  const tests = useResource<Page<TestCase>>(projectPath + '/test-cases?limit=100', revision);
  const schedules = useResource<{ items: ProjectSchedule[] }>(projectPath + '/schedules', revision, 10000);

  async function perform(label: string, action: () => Promise<void>) {
    setError('');
    setBusy(label);
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy('');
    }
  }

  function generate() {
    void perform('generate', async () => {
      const result = await api<{ plan: unknown }>(projectPath + '/test-drafts', {
        method: 'POST', body: { instruction },
      });
      setDefinition(JSON.stringify(result.plan, null, 2));
      setDraftReady(true);
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void perform('save', async () => {
      let body: unknown;
      try { body = JSON.parse(definition); } catch { throw new Error('Insira um roteiro de teste em JSON válido.'); }
      await api(projectPath + '/test-cases', { method: 'POST', body });
      setRevision((value) => value + 1);
      setDraftReady(false);
      setEditing(false);
    });
  }

  function run(testVersionId: string) {
    void perform(testVersionId, async () => {
      const key = request?.version === testVersionId ? request.key : crypto.randomUUID();
      setRequest({ version: testVersionId, key });
      const result = await api<Run>(path + '/test-runs', { method: 'POST', body: { testVersionId }, key });
      setRequest(undefined);
      openRun(result.id);
    });
  }

  return <><section className="panel">
    <div className="panel-heading">
      <div><h2>{project.name}</h2><p>{project.archivedAt ? 'Projeto arquivado' : 'Aplicativo de demonstração Study Lab'}</p></div>
      <div className="actions">
        {canManage && <button disabled={!!busy} onClick={() => void perform('archive', async () => {
          await api(projectPath, { method: 'PATCH', body: { archived: !project.archivedAt } });
          refresh();
        })}>{project.archivedAt ? 'Restaurar' : 'Arquivar'}</button>}
        {canWrite && !project.archivedAt && <button className="primary" onClick={() => setEditing(!editing)}><Plus size={16} /> Novo teste</button>}
      </div>
    </div>
    <ErrorLine>{error || tests?.error || schedules?.error}</ErrorLine>
    {editing && !project.archivedAt && <form className="form embedded" onSubmit={save}>
      <label>Descreva o teste para a IA<textarea value={instruction} rows={3} maxLength={1200}
        placeholder="Ex.: Responda quatro, finalize a sessão e verifique se o relatório aparece."
        onChange={(event) => setInstruction(event.target.value)} /></label>
      <span className="field-help">Use apenas dados fictícios. A descrição será enviada ao provedor de IA para preparar um rascunho do Study Lab.</span>
      <div className="actions"><button type="button" disabled={!!busy || instruction.trim().length < 10}
        onClick={generate}>{busy === 'generate' ? 'Gerando…' : 'Gerar rascunho'}</button></div>
      {draftReady && <p role="status">Revise o roteiro gerado. Salve quando estiver pronto para executar.</p>}
      <label>Roteiro de teste (JSON)<textarea value={definition} onChange={(event) => setDefinition(event.target.value)}
        rows={15} spellCheck={false} required /></label>
      <span className="field-help">O roteiro inicial usa a rota sem defeito. Troque a URL de navegação por <code>/defective</code> para reproduzir a falha conhecida.</span>
      <div className="actions"><button className="primary" disabled={!!busy}>{busy === 'save' ? 'Salvando…' : 'Salvar teste'}</button>
        <button type="button" onClick={() => setEditing(false)}>Cancelar</button></div>
    </form>}
    {tests?.value ? tests.value.items.length ? <ul className="test-list">{tests.value.items.map((test) => {
      const version = test.versions[0];
      return <li key={test.id}><div className="test-row"><ClipboardList size={17} aria-hidden="true" /><strong>{test.name}</strong>
        {version && canWrite && !project.archivedAt && <button disabled={!!busy}
          onClick={() => run(version.id)}>{busy === version.id ? 'Entrando na fila…' : 'Executar teste'} <ArrowRight size={15} /></button>}</div>
        {version && schedules?.value && <ScheduleControls endpoint={projectPath + '/schedules'} versionId={version.id}
          existing={schedules.value.items.find((schedule) => schedule.testVersionId === version.id)}
          canManage={canManage} archived={!!project.archivedAt} refresh={() => setRevision((value) => value + 1)}
          openRun={openRun} />}
      </li>;
    })}</ul> : <p className="empty">Nenhum roteiro salvo.</p> : !tests?.error && <p className="empty" role="status">Carregando roteiros…</p>}
  </section>
    {canBindGitHub && <GitHubBindingsPanel path={path} tests={project.archivedAt ? [] : tests?.value?.items ?? []} />}
  </>;
}

function GitHubPullRequests({ endpoint }: { endpoint: string }) {
  const [requested, setRequested] = useState(false);
  const [revision, setRevision] = useState(0);
  const result = useResource<{ items: { number: number; title: string; url: string }[] }>(
    requested ? endpoint + '/github/pull-requests' : null, revision,
  );
  return <div className="panel-footer">
    {(!requested || result?.error) && <button onClick={() => {
      setRequested(true);
      setRevision((value) => value + 1);
    }}>{result?.error ? 'Tentar consultar novamente' : 'Consultar pull requests no GitHub'}</button>}
    {requested && !result && <p role="status">Consultando o GitHub…</p>}
    <ErrorLine>{result?.error}</ErrorLine>
    {result?.value && (result.value.items.length ? <ul>{result.value.items.map(({ number, title, url }) =>
      <li key={number}><a href={url} target="_blank" rel="noreferrer">#{number} {title}</a></li>,
    )}</ul> : <p>Nenhum pull request associado ao commit.</p>)}
  </div>;
}

function GitHubCheckButton({ endpoint }: { endpoint: string }) {
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState('');
  async function publish() {
    setBusy(true);
    setError('');
    try {
      await api(endpoint + '/github/check', { method: 'POST' });
      setPublished(true);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return <div className="panel-footer">
    {!published && <button disabled={busy} onClick={() => void publish()}>
      {busy ? 'Publicando…' : 'Publicar resultado no GitHub'}
    </button>}
    {published && <p role="status">Resultado publicado no GitHub.</p>}
    <ErrorLine>{error}</ErrorLine>
  </div>;
}

function Report({ path, runId, close, canAnalyze, canPublishCheck, onFeedback }: {
  path: string; runId: string; close: () => void; canAnalyze: boolean; canPublishCheck: boolean; onFeedback: () => void;
}) {
  const endpoint = path + '/test-runs/' + runId;
  const [complete, setComplete] = useState(false);
  const result = useResource<RunDetail>(endpoint, 0, complete ? 0 : 1500);
  const run = result?.value;
  const report = run?.report;
  const captures = report?.steps?.filter((step) => step.screenshot) ?? [];
  const screenshot = captures.slice().reverse().find((step) =>
    !run?.screenshotPositions || run.screenshotPositions.includes(step.position));
  useEffect(() => { if (run?.finishedAt) setComplete(true); }, [run?.finishedAt]);
  return <section className="panel" aria-label="Detalhes da execução">
    <div className="panel-heading"><div><h2>{report?.name ?? 'Detalhes da execução'}</h2><p className="mono">{runId.slice(0, 8)}</p></div>
      <div className="actions">{run && <Status status={run.status} />}
        {run && <button type="button" onClick={onFeedback}>Enviar feedback</button>}
        <button aria-label="Fechar detalhes da execução" onClick={close}><X size={16} /></button></div></div>
    <ErrorLine>{result?.error || (report?.error && 'A execução encontrou um erro de infraestrutura.')}</ErrorLine>
    {!run && !result?.error && <p className="empty" role="status">Carregando execução…</p>}
    {run && !run.finishedAt && <p className="empty" role="status">{run.status === 'RUNNING' ? 'O Chromium está executando o roteiro.' : 'Aguardando o executor.'}</p>}
    {run?.githubRun && <p className="panel-footer">Deploy GitHub {run.githubRun.deploymentId} · commit <code>{run.githubRun.commitSha.slice(0, 12)}</code></p>}
    {run?.githubRun && <GitHubPullRequests endpoint={endpoint} />}
    {run?.githubRun && run.finishedAt && canPublishCheck && <GitHubCheckButton endpoint={endpoint} />}
    {report?.steps && <div className="report-body">
      <div><h3><Terminal size={15} /> Etapas da execução</h3>
        <ol className="steps">{report.steps.map((step) => <li key={step.position}>
          <div><span className="mono">{step.step.action}</span><span className={'step-' + step.status}>{({ passed: 'Aprovada', failed: 'Falhou', 'timed-out': 'Tempo esgotado', 'infrastructure-error': 'Erro de infraestrutura' } as Record<string, string>)[step.status] ?? step.status}</span>
            <small><Timer size={12} /> {Math.round(step.durationMs)} ms</small></div>
          {(step.expected !== undefined || step.actual !== undefined) && <dl>
            <dt>Esperado</dt><dd>{JSON.stringify(step.expected)}</dd><dt>Observado</dt><dd>{JSON.stringify(step.actual)}</dd>
          </dl>}
          {step.error && <p>{step.status === 'failed' ? 'O valor observado difere do esperado.' : 'A etapa não pôde ser concluída.'}</p>}
        </li>)}</ol>
      </div>
      {!screenshot && captures.length > 0 && <p>A captura expirou. Os resultados da execução continuam disponíveis.</p>}
      {screenshot && <figure><h3>Captura do navegador</h3>
        {/* The private image is delivered directly to the authenticated browser. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img width={1280} height={800} src={'/api/v1' + endpoint + '/screenshots/' + screenshot.position}
          alt={'Captura do navegador na etapa ' + screenshot.position} />
        <figcaption>Etapa {screenshot.position} · Chromium {report?.browserVersion}</figcaption>
      </figure>}
    </div>}
    {canAnalyze && run?.finishedAt && (run.status === 'FAILED' || run.status === 'TIMED_OUT') &&
      <FailureSuggestions endpoint={endpoint} />}
  </section>;
}

function FailureSuggestions({ endpoint }: { endpoint: string }) {
  const [analysis, setAnalysis] = useState<{ failedStep: number | null; suggestions: string[] }>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  async function requestAnalysis() {
    setWorking(true);
    setError('');
    try {
      setAnalysis(await api(endpoint + '/failure-analysis', { method: 'POST' }));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setWorking(false);
    }
  }

  return <section className="failure-suggestions" aria-labelledby="failure-suggestions-title">
    <h3 id="failure-suggestions-title">Sugestões de investigação</h3>
    <p>A IA prioriza verificações com base nos sinais da execução. Cada hipótese precisa ser confirmada.</p>
    <ErrorLine>{error}</ErrorLine>
    {analysis ? <div role="status">
      {analysis.failedStep !== null && <p>Etapa afetada: {analysis.failedStep}</p>}
      <ol>{analysis.suggestions.map((suggestion) => <li key={suggestion}>{suggestion}</li>)}</ol>
    </div> : <button disabled={working} onClick={() => void requestAnalysis()}>
      {working ? 'Analisando…' : 'Analisar falha'}
    </button>}
  </section>;
}
