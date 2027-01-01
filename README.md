# Sentinel QA

**Ship faster. Break less.**

Sentinel QA turns reviewable test definitions into deterministic browser runs. Phase 1 provides a local Playwright runner and a controlled educational fixture with a reproducible defect.

## Run locally

Requirements are Node.js 18.19 or newer, pnpm 10, and a host with the Chromium system libraries and permission to launch browser subprocesses.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium --only-shell
pnpm typecheck
pnpm test
pnpm run:fixture tests/fixtures/passing.json
pnpm run:fixture tests/fixtures/defective.json
```

The passing run exits with code 0. The defective run exits with code 1 after observing “Session complete” where the plan expects “Performance report.” Code 2 indicates validation, timeout, or infrastructure failure. Valid-plan runs print the path to a JSON report under `artifacts/run-*/` with per-step duration, observed assertion values, and any evidence files.

No environment variables are required. Optionally set `PLAYWRIGHT_BROWSERS_PATH` to the same directory for Chromium installation and subsequent runs. On a supported Linux distribution with missing browser libraries, see Playwright's dependency installer via `pnpm exec playwright install-deps chromium`.

## Define a test

Copy [passing.json](tests/fixtures/passing.json), edit the ordered steps and run the new file. Plans use schema version `1.0` and support up to 50 steps, a run budget of up to 60 seconds, and a step budget of up to 10 seconds. Targets use an accessible role and optional accessible name, label, exact text, or test ID. The [source schema](packages/test-schema/index.ts) lists the allowed actions and fields. Response status assertions inspect the latest captured response at the given path. Text assertions compare trimmed rendered text exactly.

The worker serves bundled HTML directly to Chromium through request interception. It permits the fixture origin only, blocks WebSockets and service workers and uses a fresh browser context per run. Run this proof of concept with synthetic data. Evidence files can contain selected values and visible page content. The host sandbox and filesystem permissions determine local access.

The current runner supports the bundled fixture. Network egress isolation, external domain verification, tenant authorization, SaaS endpoints, queues and cloud artifacts are later milestones. See the [architecture and backlog](docs/architecture.md).

## Phase 2 API foundation

Start a local PostgreSQL instance and create separate development and test databases. Export `DATABASE_URL` for the chosen database before generating the client, applying the migration and starting the API.

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm db:migrate
pnpm api:dev
```

The API binds to loopback by default on port 3001. `APP_ORIGIN` defaults to `http://localhost:3001`. Include that exact Origin header on write requests and preserve the session cookie between requests. Set `APP_ORIGIN` to an HTTPS origin when using `NODE_ENV=production`. See [.env.example](.env.example) for variable names and a local connection example.

With `DATABASE_URL` pointing to a dedicated, migrated test database, run `pnpm test:api`. The integration test starts the HTTP server on an ephemeral port and deletes the test accounts and organizations it created.

| Method | Route under `/api/v1` |
| --- | --- |
| GET | `/health`, `/users/me` |
| POST | `/auth/register`, `/auth/login`, `/auth/logout` |
| GET, POST | `/organizations`, `/organizations/:org/projects` |
| PATCH | `/organizations/:org/projects/:project` |
| GET, POST | `/organizations/:org/projects/:project/test-cases` |

List endpoints accept `limit` and `cursor`. Test creation accepts the Phase 1 fixture plan and persists its initial version. Organization creation assigns the owner role atomically. Project creation, editing, and archival require owner or admin membership. Test creation also allows developers. Viewers can read organization resources. Tenant-qualified foreign keys protect relationships at the database layer.

This increment supports local development. The remaining SaaS work includes verified email and account recovery, member management, and account deletion.

### Background execution and run history

Start Redis alongside PostgreSQL. Export `DATABASE_URL`, `REDIS_URL` and a shared, private `RUN_ARTIFACT_DIR` for the API and worker. Use an absolute artifact path if the processes have different working directories. Install Chromium for the worker.

```sh
pnpm db:generate
pnpm db:migrate
pnpm exec playwright install chromium --only-shell
pnpm api:dev
```

In a separate terminal with the same database and artifact settings, run `pnpm worker:dev`. Send a POST to `/api/v1/organizations/:org/test-runs` with a valid session cookie, matching Origin header, a UUID in the `Idempotency-Key` header, and a body containing the saved `testVersionId`. A new request returns HTTP 202. Reusing the same key and version returns the same run.

| Method | Route under `/api/v1` |
| --- | --- |
| GET | `/organizations/:org/test-runs` |
| GET | `/organizations/:org/test-runs/:run` |
| GET | `/organizations/:org/test-runs/:run/screenshots/:position` |

History lists runs newest first, with `limit` and `cursor`. The detail endpoint returns the status and persisted report. Screenshots are served through the session-protected API. Run requests are stored before Redis dispatch, so a stopped worker does not discard them. Each worker processes one run at a time and runs the controlled fixture only. Browser assertion failures are recorded separately from timeouts and infrastructure failures.

To verify the full flow, use dedicated test PostgreSQL and Redis instances, apply migrations, install Chromium and run `pnpm test:runs`. New evidence follows the retention policy described below. Quotas and live status streaming remain pending.

### Web dashboard

Use the same PostgreSQL, Redis and artifact configuration for the API and worker. For a browser at `http://localhost:3000`, start the API with `APP_ORIGIN=http://localhost:3000`, start the worker, then run `pnpm web:dev`. Open `http://localhost:3000` and create an account and an organization. `SENTINEL_API_URL` defaults to `http://127.0.0.1:3001`. Next.js forwards the browser's same-origin API requests to that origin.

Create a project, save a JSON test, and select **Run test**. The starter plan runs the healthy fixture. To reproduce the seeded failure, change its first navigation from `/` to `/defective` before saving. The run detail refreshes until the report is ready. The overview reflects persisted executions and calculates pass rate across passed and failed runs in the latest 25 requests.

Run `pnpm web:typecheck` and `pnpm web:build` to verify the frontend. To run `pnpm test:web`, provide `WEB_TEST_URL` and the dashboard's dedicated test `DATABASE_URL`, with the API, worker and web app running. Match the worker's artifact configuration so the test can clean up the screenshots it creates. The browser test creates two organizations, runs a failing plan, verifies the rendered screenshot, tests tenant isolation, and checks sign-in and run history. Set `WEB_TEST_SCREENSHOTS` to an output directory to also capture the desktop and mobile layouts.

### Site público e painel em português

A interface principal em Vite inclui as páginas públicas e o painel em `/painel`. Com a API e o worker em execução, defina `APP_ORIGIN=http://localhost:3000` no processo da API e abra o mesmo endereço no navegador.

```sh
npm run site:dev
npm run build
npm run site:preview
```

O build fica em `apps/site/dist`. Em produção, sirva essa pasta com fallback para `index.html` nas rotas da interface e encaminhe `/api/v1` à API no mesmo domínio. O servidor Vite de desenvolvimento e prévia já encaminha a API.

A aba Planos reserva as informações comerciais e de pagamento. Aguardam configuração os dados dos planos, o provedor de pagamento e o número de WhatsApp. A demonstração pública usa uma captura incluída de uma execução real no aplicativo controlado Study Lab.

O teste `npm run test:web` usa o site Vite em `WEB_TEST_URL` com PostgreSQL, API e worker de teste. `WEB_TEST_SCREENSHOTS` salva capturas da página pública e do painel em desktop e celular.

### Armazenamento privado de evidências (S3)

Aplique as migrações com `pnpm db:migrate` e gere o cliente com `pnpm db:generate`. Para armazenar novas capturas em S3, provisione um bucket privado e configure na API e no worker:

| Variável | Uso |
| --- | --- |
| `ARTIFACT_S3_BUCKET` | Nome do bucket privado. Sem esta variável, novas capturas ficam em disco. |
| `ARTIFACT_S3_REGION` | Região do bucket. O padrão é `us-east-1`. |
| `ARTIFACT_S3_ENDPOINT` | Endpoint opcional para um serviço compatível, como MinIO. Em produção, use HTTPS. |
| `ARTIFACT_S3_PATH_STYLE` | Use `true` quando exigido pelo serviço compatível. |
| `ARTIFACT_RETENTION_DAYS` | Retenção de novas capturas, de 1 a 365 dias. O padrão é 30. |

Em AWS, habilite o bloqueio de acesso público no bucket. No MinIO, mantenha a política de acesso anônimo desabilitada. Use um bucket dedicado e configure o SDK com a identidade de cada processo. Restrinja a API a `s3:GetObject` e o worker a `s3:PutObject` e `s3:DeleteObject`, limitados ao prefixo `sentinel/runs/`. Para testes locais, o SDK também aceita `AWS_ACCESS_KEY_ID` e `AWS_SECRET_ACCESS_KEY` fornecidos em tempo de execução.

A API verifica organização, execução e prazo de retenção antes de servir a captura. O relatório permanece disponível após a expiração. O worker tenta remover os objetos expirados a cada minuto, em lotes. Para exclusão física com versionamento ativo, configure também uma regra de ciclo de vida para as versões não atuais ou use um bucket dedicado sem versionamento. Capturas locais anteriores à migração continuam acessíveis pelo caminho existente e seguem a política manual anterior. Preserve o volume local enquanto essas capturas forem necessárias.

Execute `pnpm test:runs` com PostgreSQL e Redis descartáveis. Configure também um bucket S3 privado de teste para verificar a gravação, a leitura autenticada, o bloqueio de leitura anônima e a expiração.

### Rascunho de teste com IA

No processo da API, configure `OPENAI_API_KEY` e `AI_PLANNER_MODEL` com um modelo que aceite Structured Outputs na Responses API. No painel, abra um projeto ativo, clique em **Novo teste**, preencha **Descreva o teste para a IA** e clique em **Gerar rascunho**. Revise e edite o JSON, clique em **Salvar teste** e inicie a execução quando quiser. O editor manual também funciona quando o provedor está indisponível.

O planejador usa um catálogo fechado de operações do Study Lab. A integração envia a descrição e as instruções fixas do catálogo, com `store: false`. Não envie dados pessoais, cookies ou credenciais. A API bloqueia alguns formatos comuns de segredos antes de chamar o provedor. Esse filtro é uma proteção parcial. O modelo devolve IDs de passos, que o servidor converte em ações permitidas e valida pelo schema do executor.

A integração faz uma tentativa de até 15 segundos, com limite de saída de 1.200 tokens. Esta primeira versão aplica cinco solicitações por organização e 60 por instância a cada hora UTC e até duas chamadas simultâneas por instância. Registra apenas a organização e a contagem de tokens das respostas válidas quando o provedor retorna esses dados. Limites distribuídos, faturamento e diagnóstico de falhas por IA ficam para incrementos posteriores.

A validação automatizada usa um provedor injetado e executa o plano aprovado no Chromium. Uma chamada ao provedor real depende da configuração da API.

### Sugestões de investigação de falhas

Em um relatório de uma execução com falha de asserção ou tempo esgotado, selecione **Analisar falha**. Pessoas com permissão de escrita na organização podem solicitar sugestões. A análise prioriza até três verificações de um catálogo e aparece separada da evidência do navegador. Ela não altera, confirma nem reclassifica o resultado original.

A API envia somente a categoria, a posição da etapa afetada quando conhecida, o tipo de asserção, um indicador de valor ausente e as contagens de erros e pedidos de rede com falha. Valores esperado e observado, seletores, conteúdo de páginas, capturas, URLs e logs brutos não fazem parte da chamada.

A análise usa `OPENAI_API_KEY` e `AI_FAILURE_MODEL`, com fallback para `AI_PLANNER_MODEL`. Compartilha os limites do planejador e usa uma tentativa de até 15 segundos e 300 tokens de saída. As sugestões são exibidas na sessão atual do painel. Esta entrega não cria histórico de análises.

### Limites de execução da alfa

A API aplica dois limites por organização: `RUN_MONTHLY_LIMIT` (padrão 20 pedidos aceitos por mês UTC) e `RUN_PENDING_LIMIT` (padrão 2 execuções somando fila e execução). Configure ambos como inteiros positivos ao iniciar a API e o worker. Use os mesmos valores em todas as instâncias.

Cada pedido aceito conta uma vez quando entra na fila. Uma repetição com a mesma chave de idempotência não consome outra unidade. Falhas, timeouts e erros de infraestrutura continuam contabilizados como execuções admitidas. Liberação de espaço na fila independe do consumo mensal. O contador deriva do histórico persistido e não representa cobrança.

O endpoint `GET /api/v1/organizations/:org/usage` e a visão geral mostram consumo, limite e renovação do mês. A reserva usa a mesma transação que cria a execução e serializa pedidos concorrentes por organização.

### Agendamento de testes

Após aplicar a migração, proprietários e administradores podem abrir um projeto e clicar em **Agendar teste** ao lado de uma versão salva. Configure a primeira execução em UTC e a frequência horária, diária ou semanal. O painel mostra o próximo horário, o resultado da última ocorrência e permite pausar ou retomar o agendamento.

O worker verifica os horários a cada cinco segundos. A execução e o registro da ocorrência são gravados na mesma transação. Horários já vencidos são consolidados em uma ocorrência quando o worker retorna, mantendo o horário-base da recorrência. Ocorrências bloqueadas pela cota ou pela fila são puladas e identificadas no painel. Um projeto arquivado pausa o agendamento ao processar a próxima ocorrência. Retomar um agendamento mantém o horário-base e avança datas vencidas.

Após configurar PostgreSQL, Redis e Chromium para testes, execute `npm run test:schedules`.

### Notificações de execução

Após aplicar a migração, abra **Notificações** no painel. A primeira falha de uma versão gera um aviso. Novas falhas consecutivas dessa versão não geram duplicatas. A primeira aprovação após uma falha gera um aviso de recuperação. Timeouts e erros de infraestrutura aparecem no histórico e não mudam a sequência de falhas e aprovações usada pelos avisos.

Todos os membros da organização podem abrir os avisos e consultar a execução correspondente. Cada membro controla a própria leitura. Nesta versão, as notificações aparecem no painel e começam a ser geradas para novos resultados após a migração.

### Feedback da alfa

Aplique as migrações e abra **Feedback** no painel. O formulário coleta categoria e descrição. A execução é opcional e pode ser vinculada diretamente pelo botão **Enviar feedback** do relatório. A API limita os envios a dez por membro em uma hora na organização.

Proprietários e administradores veem os relatos da organização e podem marcar como revisados. Os demais membros veem os próprios relatos. A revisão registra a data e pode ser repetida sem alterá-la. O fluxo fica dentro da organização e não envia mensagens para destinatários externos.

### Cadastro da alfa privada

Aplique a nova migração e defina `ALPHA_INVITE_ONLY=true` em todas as instâncias da API da alfa. No modo de desenvolvimento aberto, mantenha o padrão `false`. Contas existentes continuam entrando com e-mail e senha. O convite autoriza um cadastro vinculado ao endereço selecionado e não substitui a verificação de e-mail.

Em uma sessão de administração com `DATABASE_URL` apontando para o banco da alfa, emita ou revogue convites:

```sh
npm run alpha:invite -- create participante@example.test 48
npm run alpha:invite -- revoke <id-do-convite>
```

O comando de criação imprime o código uma vez. Compartilhe-o em particular com o participante, junto com o endereço da página `/cadastro`. O prazo padrão é de 48 horas e pode ser ajustado de 1 a 168 horas. O banco guarda apenas o resumo do código, além do e-mail e das datas de ciclo de vida. Cadastro e consumo acontecem na mesma transação.

Execute `npm run test:invites` em um PostgreSQL de teste migrado. Para testar o formulário por convite no navegador, habilite `ALPHA_INVITE_ONLY=true` na API e `WEB_TEST_INVITES=true` no processo de `npm run test:web`.

### Saúde operacional da alfa

Aplique a migração antes de iniciar a API e o worker. Os endpoints de saúde ficam sob `/api/v1`:

| Endpoint | Sinal |
| --- | --- |
| `GET /health/live` | A instância da API está respondendo. |
| `GET /health` | A API conseguiu consultar o PostgreSQL. |
| `GET /health/ready` | O PostgreSQL registrou recentemente um ciclo saudável de pelo menos um worker. Retorna 503 quando o sinal expira ou o banco está indisponível. |

O worker tenta atualizar o sinal a cada cinco segundos após consultar agendamentos, despachar a fila e receber resposta do Redis. A prontidão fica degradada após 30 segundos sem atualização. O painel mostra o estado da fila na visão geral. A sondagem não inicia um navegador, não valida um bucket e não impede novas submissões enquanto o worker estiver indisponível. As submissões aceitas continuam persistidas no PostgreSQL.

Teste com `npm run test:health` usando PostgreSQL migrado e Redis dedicados. O teste controla o registro de prontidão do banco de teste. Rode-o em separado de outras suítes que estejam com workers ativos no mesmo banco.

### Planos e limites por organização

Aplique a migração antes de usar o catálogo privado. O operador pode criar ou atualizar um plano, atribuí-lo a uma organização e voltar aos limites padrão:

```text
npm run alpha:plan -- upsert <slug> <nome> <limite-mensal> <limite-pendente>
npm run alpha:plan -- assign <id-organização> <slug>
npm run alpha:plan -- clear <id-organização>
```

Execute com `DATABASE_URL` apontando para o ambiente desejado. O identificador do plano usa letras minúsculas, dígitos e hífens. A API e o worker aplicam a mesma regra e o painel mostra o plano atribuído. Uma troca de plano preserva o consumo acumulado e as execuções já aceitas. Organizações sem plano usam os limites da alfa configurados por ambiente. O catálogo começa vazio. Preços, cobrança e publicação comercial dos planos ainda dependem de configuração.

### Catálogo comercial proposto

A página `/planos` usa os cinco planos, preços mensais em USD, créditos e recursos planejados da seção 25 do briefing. Enterprise permanece sob consulta. Os meios de pagamento e a conversão comercial de créditos ainda estão em configuração. A alfa continua contabilizando cada execução aceita como uma unidade de sua cota operacional.

Para inicializar os quatro planos com limites numéricos no banco, aplique as migrações e rode `npm run alpha:plan -- initialize-catalog <limite-pendente>`. Informe a capacidade de fila por organização que esse ambiente suporta. O comando preserva planos já cadastrados e não atribui planos nem cria cobrança. A atribuição por organização é feita com `alpha:plan -- assign`.

O limite de projetos conta apenas os projetos ativos. Arquivar libera espaço. Criar ou restaurar um projeto exige uma vaga disponível. Para um plano personalizado, `alpha:plan -- upsert` aceita o limite de projetos como último argumento opcional, ou `none` para removê-lo explicitamente.

### Cobrança em sandbox

Inicialize o catálogo comercial e aplique as migrações no banco de desenvolvimento.
Configure os três preços recorrentes mensais em USD de uma conta Stripe de teste.
Use as variáveis de sandbox de `.env.example`. A chave publicável de teste vai para o Vite.
Mantenha a chave secreta e o segredo do webhook apenas na API. Ative `BILLING_SANDBOX=true`
para habilitar a API de teste.

Encaminhe eventos snapshot com Stripe CLI e use o segredo mostrado por `stripe listen`:

```sh
stripe listen --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted --forward-to http://localhost:3001/api/v1/billing/stripe/webhook
```

Entre no painel como proprietário e abra o checkout com um cartão de teste do Stripe.
Confira se o plano muda após o webhook. Cancele a assinatura de teste pelo painel do Stripe
e confira a volta ao plano Free.

### Monitoramento operacional

Monitore `/api/v1/health/live` para detectar quando a API deixa de responder e
`/api/v1/health/ready` para detectar indisponibilidade do banco ou do worker.
Configure o coletor para alertar após falhas consecutivas na prontidão.

Para medir acúmulo na fila, configure `OPERATIONS_METRICS_TOKEN` com um segredo
aleatório e use o endpoint privado abaixo no coletor. Configure a URL interna
da API e mantenha o token no gerenciador de segredos do coletor.

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/v1/operations/metrics -Headers @{
  Authorization = "Bearer $env:OPERATIONS_METRICS_TOKEN"
}
```

O JSON informa a prontidão do worker e a contagem e idade da execução mais antiga
em cada estado ativo. Alerta de idade da fila deve usar `runs.oldestQueuedSeconds`
e um limite compatível com o tempo de espera aceitável. Use
`runs.oldestRunningSeconds` para investigar execuções que ultrapassem o tempo
normal do ambiente. O campo de idade é nulo quando o estado está vazio.
O endpoint responde 404 sem o token correto e 503 quando o banco está indisponível.

### Gatilho de deploy do GitHub App

Crie um GitHub App privado, conceda leitura de Deployments e assine o evento
Deployment status. Instale o App apenas nos repositórios autorizados.
Configure `POST /api/v1/integrations/github/webhook` como URL HTTPS do webhook e
defina o mesmo segredo no App e em `GITHUB_APP_WEBHOOK_SECRET` na API.

Aplique as migrações em um ambiente de teste. Em `GITHUB_APP_BINDINGS`, configure
um array JSON com `installationId` e `repositoryId` numéricos, `environment`
igual ao ambiente do deploy e os UUIDs `organizationId` e `testVersionId` de um
roteiro autorizado do Study Lab. Cada combinação de instalação, repositório e
ambiente deve ter apenas um vínculo.

Um deploy concluído com sucesso solicita uma execução pelo fluxo normal da fila.
Reenvios do mesmo deploy reaproveitam a execução. O commit aparece no relatório
privado. O executor usa exclusivamente o roteiro salvo no SentinelQA. Se a cota
impedir a execução, reenvie o webhook pelo GitHub depois de liberar capacidade.

Para consultar pull requests a partir de um relatório, conceda também leitura de
Pull requests ao App e configure `GITHUB_APP_CLIENT_ID` e `GITHUB_APP_PRIVATE_KEY`
na API. Passe a chave PEM com quebras de linha ou com sequências literais `\n`
pelo gerenciador de segredos. A API solicita um token limitado ao repositório
vinculado e consulta até 30 pull requests associados ao commit quando o usuário
clica em **Consultar pull requests no GitHub**.

Para publicar resultados como Check Runs, conceda **Checks: Read and write** ao App
e configure `GITHUB_APP_ID` com seu ID numérico, além das credenciais já descritas.
Use uma origem pública HTTPS em `APP_ORIGIN` para que o link do Check Run abra o
relatório. Um proprietário ou administrador pode clicar em **Publicar resultado
no GitHub** após a conclusão da execução. O GitHub recebe a conclusão e o link
do painel. O relatório e as capturas continuam disponíveis aos membros da
organização no SentinelQA.

O operador pode cadastrar um repositório autorizado sem `testVersionId` e usar
`repositoryName` para exibir um nome no painel. O gatilho começa pausado. Na
seção Projetos, o proprietário abre um projeto ativo e usa **Vínculos com
GitHub** para atribuir um roteiro, pausar ou retomar a execução por deploy.
Vínculos antigos com `testVersionId` continuam funcionando até serem alterados
pelo painel. Para revogar o acesso da organização ao repositório, remova o
vínculo da configuração do servidor.

### Ambiente descartável no Windows

Com o Docker Compose disponível, inicie PostgreSQL e Redis locais e aguarde as
sondagens de saúde. Os dados são descartáveis e as portas só escutam em localhost.
Use estas credenciais exclusivamente neste ambiente.

```powershell
docker compose -f compose.test.yaml up -d --wait
$env:DATABASE_URL = 'postgresql://sentinelqa_test:sentinelqa_local_test@127.0.0.1:55432/sentinelqa_test?schema=public'
$env:REDIS_URL = 'redis://127.0.0.1:56379/0'
npm.cmd run db:generate
npm.cmd run db:migrate
npm.cmd run test:health
npm.cmd run test:api
npm.cmd run test:runs
```

Rode as suítes em sequência. Para devolver os recursos quando terminar, use
`docker compose -f compose.test.yaml down`. O encerramento descarta os dados de
teste. Os testes com Stripe e GitHub reais em sandbox ainda requerem as contas
e configurações descritas nas seções correspondentes.
