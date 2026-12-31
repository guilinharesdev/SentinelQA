# Sentinel QA architecture

Phase 1 is a local command-line workflow. A reviewed JSON definition passes through Zod validation and an allowlisted Playwright interpreter. A disposable Chromium context renders only the bundled synthetic application. The report is JSON and screenshots live beside it. The runner has no external URL input.

```mermaid
sequenceDiagram
    Developer->>CLI: Run reviewed JSON plan
    CLI->>Schema: Validate limits and actions
    CLI->>Chromium: Open fresh context
    Chromium->>Fixture: Render controlled application
    Chromium-->>CLI: Observations and screenshots
    CLI-->>Developer: Report and exit status
```

## Persistence design for Phase 2 and later

```mermaid
erDiagram
    USER ||--o{ SESSION : signs_in
    USER ||--o{ ORGANIZATION_MEMBER : holds
    ORGANIZATION ||--o{ ORGANIZATION_MEMBER : authorizes
    ORGANIZATION ||--o{ PROJECT : owns
    PROJECT ||--o{ PROJECT_ENVIRONMENT : configures
    PROJECT_ENVIRONMENT ||--o{ DOMAIN_VERIFICATION : authorizes
    PROJECT_ENVIRONMENT ||--o{ ENCRYPTED_SECRET : references
    PROJECT ||--o{ TEST_SUITE : groups
    PROJECT ||--o{ TEST_CASE : defines
    TEST_SUITE ||--o{ SUITE_TEST : orders
    TEST_CASE ||--o{ SUITE_TEST : joins
    TEST_CASE ||--o{ TEST_VERSION : versions
    TEST_VERSION ||--o{ TEST_RUN : executes
    PROJECT_ENVIRONMENT ||--o{ TEST_RUN : targets
    TEST_RUN ||--o{ TEST_STEP_RESULT : records
    TEST_RUN ||--o{ EXECUTION_ARTIFACT : produces
    PROJECT ||--o{ ISSUE : tracks
    ISSUE ||--o{ ISSUE_OCCURRENCE : groups
    TEST_RUN ||--o{ ISSUE_OCCURRENCE : observes
    TEST_CASE ||--o{ SCREENSHOT_BASELINE : approves
    SCREENSHOT_BASELINE ||--o{ VISUAL_COMPARISON : measures
    TEST_RUN ||--o{ VISUAL_COMPARISON : compares
    TEST_SUITE ||--o{ SCHEDULE : triggers
    ORGANIZATION ||--o{ INTEGRATION : installs
    INTEGRATION ||--o{ WEBHOOK_EVENT : receives
    ORGANIZATION_MEMBER ||--o{ NOTIFICATION : receives
    ORGANIZATION_MEMBER ||--o{ NOTIFICATION_PREFERENCE : configures
    ORGANIZATION ||--o{ SUBSCRIPTION : holds
    PLAN ||--o{ SUBSCRIPTION : defines
    ORGANIZATION ||--o{ USAGE_RECORD : consumes
    ORGANIZATION ||--o{ AUDIT_LOG : records
    ORGANIZATION ||--o{ API_KEY : issues
```

Use PostgreSQL UUID keys, timestamps and explicit lifecycle fields. Carry organization ID on every tenant-owned row and use tenant-qualified composite foreign keys to prevent cross-organization relations. Make membership unique by organization and user, versions unique by case and revision, steps unique by run and position, and issues unique by project, environment and fingerprint. Index runs by organization, project and descending creation date. Uniquely identify provider events and schedule occurrences. Record queue intents transactionally and pin the approved version in every run. Store private object keys on artifact rows, encrypt credentials separately, and store API key digests. Retention jobs remove expired artifacts and log deletions.

## Prioritized backlog

1. Phase 1. Implement the schema, Chromium interpreter, fixture and reports. Acceptance requires a passing run, a reproducible seeded assertion failure with a screenshot, and rejected invalid plans.
2. Phase 2. Add Next.js, NestJS, Prisma migrations, PostgreSQL, organization roles, Redis/BullMQ, private S3-compatible evidence and run history. Verify isolation between two tenants end to end.
3. Phase 3. Add a provider-independent planner with schema validation and approval. Verify generated plans through the same engine with synthetic data.
4. Private alpha. Add quotas, durable scheduling, notifications and worker isolation. Verify resource limits and failure recovery before admitting external targets.
5. Commercial MVP. Add sandbox billing, GitHub App integration and operational instrumentation. Verify webhook idempotency and authorized deployment environments.
6. Advanced testing. Add pixel comparison, accessibility, synthetic performance and further browser support incrementally.

## Risks and decisions

External browsing needs verified ownership, per-request policy, a connection-level egress broker with DNS rebinding protection, and disposable non-root workers with resource ceilings. Treat selectors, page content and AI output as untrusted. Public-target evidence requires explicit retention and redaction controls before storing screenshots, console logs or traces. The local fixture uses synthetic values and no credentials. NEON requires confirmed authorization and an approved test account or staging environment. Auth, AI and billing providers remain open decisions. English is the product default and USD is the planned billing currency.

The fixture uses a two-column study workflow with a question on the left and progress on the right. Collapse to one column on mobile. Use the Sentinel palette, sans-serif body text, monospace progress, a visible focus ring and semantic form controls. The report heading supplies the intentional pass/fail variation.

## Phase 2 API foundation implemented

The NestJS API stores opaque session token digests and uses HTTP-only cookies. Scrypt with an individual salt protects each password. Mutation requests must match the configured origin. Login and registration are throttled per IP within a single process. Cross-instance rate limiting and session retention jobs remain deployment work.

The initial Prisma migration covers users, sessions, organizations, memberships, projects, test cases and test versions. The API checks membership before accessing tenant resources and uses compound organization/resource keys for updates and database relationships. First-version creation takes a row lock so archival and writes serialize. The integration test exercises two organizations, an owner and a viewer with real HTTP requests and PostgreSQL constraints.

## Phase 2 background execution implemented

The API stores each authorized run and its pinned test version in PostgreSQL. A unique organization-scoped idempotency key deduplicates requests. The worker reconciles pending database rows into BullMQ using the run ID as the Redis job ID. Retries are bounded by BullMQ and the persisted attempt ID fences final writes from stale attempts. Job state reconciliation records terminal queue failures as infrastructure errors.

Evidence lives in a private directory scoped to the run and attempt. The API serves screenshots after checking organization membership and scoping the run lookup. Local storage requires a shared volume across the API and worker. Object storage and retention remain future work.

## Phase 2 web dashboard

Next.js serves the workspace and forwards same-origin requests to the API. The browser keeps the HTTP-only session cookie and relies on the API for authorization. Organization changes remount organization-scoped views and cancel outstanding requests. The overview derives metrics from stored runs. The run detail polls until completion, then displays the stored report and requests screenshots through the authenticated endpoint.

The visual review covered the desktop report and mobile viewport widths of 390 and 320 pixels. The Refactoring UI quick diagnostic scored 9/10 in this review. The remaining item is strict spacing-scale consistency in compact controls and table rows.

## Interface pública e painel em Vite

O site em `apps/site` inclui as rotas públicas e carrega sob demanda o componente de dashboard compartilhado com o Next.js. A identidade usa as famílias Space Grotesk e IBM Plex Mono, superfícies monocromáticas e cores semânticas para o resultado dos testes. A demonstração usa uma captura sintética autorizada do Study Lab produzida pelo worker. GSAP é carregado sob demanda na página inicial. O deslocamento em camadas é aplicado apenas em telas largas e a preferência por movimento reduzido mantém o conteúdo estático.

Na revisão visual, a direção tipográfica e a hierarquia ficaram em 9/10 no diagnóstico interno das skills. O próximo ajuste visual seria uniformizar os espaçamentos internos dos controles do painel com os da interface pública.

## Retenção e armazenamento de capturas

O manifesto de capturas usa uma relação entre organização e execução no PostgreSQL. O worker cria o manifesto antes de enviar a captura ao armazenamento. Os objetos são identificados por organização, execução, tentativa e etapa. O relatório é publicado após os uploads, e a API serve apenas objetos da tentativa publicada e dentro da retenção. A chave do objeto e as credenciais não são retornadas pela API.

O modo S3 usa um diretório temporário no worker durante a captura. O modo local preserva a leitura de evidências antigas e aplica retenção aos novos registros. A limpeza é idempotente e retenta exclusões que falharam. A configuração do bucket e o bloqueio de acesso público pertencem ao provisionamento.

## Fase 3 — Rascunhos de teste

O endpoint `POST /api/v1/organizations/:org/projects/:project/test-drafts` exige permissão de escrita e projeto ativo. O catálogo do Study Lab é estático. O modelo recebe o pedido e pode selecionar IDs desse catálogo por meio de uma resposta estruturada. A API converte os IDs em ações e valida o plano. O endpoint de rascunho não grava registros de teste nem agenda execuções. Salvamento e execução passam pelos fluxos existentes e exigem ações explícitas no painel.

A análise de falhas é solicitada sob demanda em `POST /api/v1/organizations/:org/test-runs/:run/failure-analysis`. Ela projeta o relatório em sinais permitidos, limita as opções de investigação no schema do provedor e valida a seleção novamente no servidor. A resposta é transitória. O relatório do executor continua sendo a fonte do resultado e das evidências.

## Fase 4 — Limites de uso

O limite da alfa conta admissões no mês UTC pelo histórico persistido e limita a quantidade de execuções pendentes por organização. O lock na linha da organização abrange projetos diferentes e instâncias distintas da API. A transação verifica pedidos idempotentes antes da cota, valida a versão ativa e grava a execução com a mesma referência temporal usada pelo cálculo do mês. Essa política antecede o faturamento.

Agendamentos fixam uma versão e calculam as próximas ocorrências em UTC. Os disparos automáticos e manuais compartilham a mesma transação de admissão e os mesmos limites por organização. O worker bloqueia cada agendamento durante o disparo e grava o próximo horário junto com o resultado, o que evita duplicatas após falhas ou entre workers. A alfa conserva a última ocorrência e o último disparo aceito por agendamento.

As notificações de falha e recuperação ficam no PostgreSQL. O worker grava o aviso na mesma transação que publica o resultado e serializa transições da mesma versão de teste. A leitura por usuário é idempotente e vinculada à participação na organização. Falhas de infraestrutura e timeouts não geram alertas de regressão nessa entrega.

O feedback da alfa vincula cada relato à participação do autor na organização, com associação opcional a uma execução da mesma organização. A listagem protege o escopo do autor e as permissões de revisão. O envio e a verificação da cota usam uma transação com lock na participação do autor. A exclusão da participação ou da execução vinculada remove o relato associado.

O cadastro da alfa pode exigir um código de uso único vinculado a e-mail e com expiração. A API valida o estado por atualização condicional e grava usuário, sessão e consumo do convite em uma única transação. O comando operacional emite e revoga convites. A distribuição deles é feita pelo operador.

A prontidão da alfa usa um sinal compartilhado no PostgreSQL. Um worker o atualiza depois de um ciclo de despacho e agendamento sem erros e de uma resposta do Redis. O banco fornece a referência temporal para a janela de 30 segundos. A API expõe a prontidão separada da vivacidade e devolve apenas estados resumidos.

## Fase 5 — Limites por plano

O catálogo de planos de execução e as atribuições ficam no PostgreSQL. A admissão de execuções manuais e agendadas consulta os limites da organização dentro do fluxo transacional existente. A mudança de limites segue válida para novas admissões e preserva o histórico do mês. A atribuição é uma operação administrativa via CLI. Ela é independente de liquidação de pagamentos nesta etapa.

A comparação pública e a inicialização do catálogo operacional usam a mesma definição da seção 25. O controle de projetos ativos serializa criação, arquivamento e restauração pelo lock da organização. A capacidade simultânea é informada pelo operador durante a inicialização. Os limites comerciais detalhados por consumo de navegador e IA permanecem para o faturamento.
