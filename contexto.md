# SentinelQA — Contexto para continuar em outro computador

Registro de continuidade em 1º de janeiro de 2027. Este documento preserva as decisões da sessão anterior, o que foi entregue e o próximo trabalho. A Fase 5 foi iniciada e o fluxo está validado localmente com o aplicativo controlado Study Lab.

## O que consultar

1. [Briefing original completo](docs/briefing-original.md). Consulte a seção 25 para planos e faturamento, a 28 para segurança, a 35 para o roteiro, a 36 para o NEON e as seções 37–38 para o critério de entrega. As decisões posteriores descritas aqui prevalecem quando atualizam o briefing. A cópia local dispensa o anexo da sessão antiga.
2. [README](README.md) e [.env.example](.env.example). São a referência de configuração. Use a seção **Site público e painel em português** como entrada do frontend atual. As seções anteriores registram a evolução do projeto.
3. [Arquitetura](docs/architecture.md), [schema Prisma](packages/database/prisma/schema.prisma) e [migrações](packages/database/prisma/migrations/). O diagrama inicial inclui entidades planejadas. O schema e as migrações refletem o que existe.
4. [package.json](package.json), [API](apps/api/routes.ts) e [testes de integração](tests/integration/) para confirmar comandos, rotas e comportamentos. Confira o estado do Git antes de editar.

## Produto e decisões já aprovadas

O SentinelQA é um SaaS de testes web para empreendedores e desenvolvedores. A IA prepara um roteiro revisável e sugere investigações. O resultado oficial vem de verificações determinísticas do navegador e de evidências reproduzíveis.

A interface atual usa **português do Brasil** e a proposta comercial usa **USD**. Preserve o visual em preto, branco e grafite, com Space Grotesk, IBM Plex Mono, Lucide e GSAP. [Sula](https://sula.ink/) e [CNSL404](https://www.cnsl404.com/) são referências de direção, sem copiar textos, código, imagens ou logos. A demonstração usa uma captura real do Study Lab. Use **[A PREENCHER]** onde faltarem dados reais, como WhatsApp ou meios de pagamento. Não invente depoimentos, estatísticas, prêmios ou preços.

Em uma nova repaginação ampla, consulte as skills em [.claude/skills](.claude/skills/). Use `frontend-design`, `top-design` e `refactoring-ui` na direção visual e `gsap-core`, `gsap-scrolltrigger` e `microinteractions` no movimento. A ordem combinada é esclarecer o que falta, apresentar a direção em até dez linhas, aguardar o OK e implementar. Respeite `prefers-reduced-motion`, teste desktop e 390 px e rode `npm run build`.

## Mapa do projeto

| Caminho | Responsabilidade |
| --- | --- |
| [apps/site](apps/site/) | Entrada principal em Vite, React, TypeScript e Tailwind. Site público, cadastro, login e painel. Faz proxy de `/api/v1` em desenvolvimento e prévia. |
| [apps/web/app](apps/web/app/) | Componentes React compartilhados do painel. A entrada Next.js anterior ainda existe. Para abrir o produto atual, use `site:dev`. |
| [apps/api](apps/api/) | NestJS, API `/api/v1`, sessão, autorização, projetos, testes, uso, planos e módulos administrativos. |
| [apps/worker](apps/worker/) | Worker BullMQ, despacho de pedidos, agendamentos, evidências, retenção e prontidão. Inclui a CLI da fixture. |
| [packages/test-schema](packages/test-schema/) e [packages/test-engine](packages/test-engine/) | Schema Zod e motor Playwright com ações e asserções permitidas. |
| [packages/ai-engine](packages/ai-engine/) | Planejador, análise de falhas e adaptador OpenAI do lado do servidor. |
| [packages/database](packages/database/) | Prisma, migrações, admissão de execuções, cotas, agendamentos, notificações, convites e planos. |
| [packages/shared](packages/shared/) | Catálogo comercial compartilhado e armazenamento de capturas em disco ou S3. |
| [scripts](scripts/) e [tests](tests/) | Comandos administrativos, testes unitários, integração, navegador e dados controlados. |

## O que já foi feito

| Fase | Entrega validada localmente |
| --- | --- |
| **1 — Motor** | Chromium real, schema, ações e asserções, captura e relatório JSON. A fixture saudável passa. Em `/defective`, o teste espera `Performance report` e encontra `Session complete`. |
| **2 — Fundação SaaS** | Cadastro, login, logout, senha com scrypt e cookie HTTP-only. Organizações, papéis, projetos, testes com versão inicial, histórico e isolamento. Pedidos persistidos antes do despacho, com idempotência. Worker separado em Redis/BullMQ. Painel integrado. Capturas protegidas pela API, armazenamento local ou S3 compatível e retenção padrão de 30 dias para novas capturas. S3 foi testado em emulador local com acesso anônimo bloqueado no ambiente de teste. |
| **3 — IA** | Rascunho a partir de uma descrição em português para o Study Lab. A API converte IDs de um catálogo fechado em ações validadas. Gerar, revisar, salvar e executar são ações separadas. Relatórios com falha ou timeout oferecem sugestões de investigação baseadas em sinais técnicos selecionados. Validação com provedor simulado e Chromium real. Use chave e modelo no servidor para ativar o provedor real. |
| **4 — Alfa privada** | Cotas, agendamento horário, diário e semanal em UTC, pausa e retomada, notificações internas de falha e recuperação, leitura individual, feedback com vínculo opcional à execução, cadastro por convite e prontidão da fila. Houve validação local de concorrência, isolamento, reinício do worker e fluxo pelo painel. |
| **5 — MVP comercial, início** | Catálogo interno e atribuição por CLI. Cotas do plano valem para execuções manuais e agendadas e aparecem no painel. Limite de projetos ativos, com arquivamento liberando vaga e restauração respeitando a cota. A comparação pública em `/planos` foi validada em 390 px. Cobrança segue pendente. |

A alfa externa ainda não foi lançada. Continuam abertos, entre outros, verificação de e-mail e recuperação de conta, gestão de membros, cancelamento de execução, atualização por SSE, notificações externas, alvos externos e faturamento. Convite de cadastro não equivale a comprovação de e-mail. O painel usa consultas periódicas. Confira o briefing para o escopo completo de itens posteriores.

### Catálogo do briefing já adotado

| Plano | Preço mensal provisório | Projetos ativos | Créditos mensais propostos | Recursos planejados |
| --- | --- | ---: | ---: | --- |
| Free | US$ 0 | 1 | 20 | Criador básico de testes e retenção limitada. |
| Indie | US$ 19 | 3 | 200 | Planejamento por IA, agendamentos e relatórios padrão. |
| Startup | US$ 49 | 10 | 750 | GitHub, regressão visual e colaboração. |
| Team | US$ 149 | 30 | 2.500 | Análises avançadas, maior concorrência e retenção estendida. |
| Enterprise | Sob consulta | Personalizado | Personalizado | Controles avançados, suporte e implantação negociados. |

Os valores são da seção 25, confirmada pelo usuário como referência. O catálogo operacional é inicializado via `npm run alpha:plan -- initialize-catalog <limite-pendente>`. O operador informa a capacidade da fila no ambiente porque o briefing não deu números exatos. A inicialização preserva planos existentes e não atribui planos. A cota operacional conta pedidos aceitos no mês UTC. A conversão comercial por tempo de navegador e consumo de IA ainda precisa ser definida. Recursos planejados na tabela podem estar pendentes.

## Como abrir em outro computador

A próxima máquina roda **Linux nativo**. Use PostgreSQL e Redis instalados
diretamente no Linux ou serviços de desenvolvimento já disponíveis. O WSL
não faz parte desse fluxo. Docker Compose é opcional. No Debian ou Ubuntu,
se faltarem bibliotecas do navegador, use
`pnpm exec playwright install --with-deps chromium --only-shell`.

A cópia precisa incluir os arquivos novos e modificados ainda não registrados
no Git. Confira `git status --short` na origem e no destino antes de editar.
Leve o lockfile, o briefing, as migrações, os testes, os módulos da API e as
skills locais. Reinstale dependências no Linux. Banco, credenciais, contêineres,
processos e capturas externas ao repositório são configurações separadas.
Neste Windows não foi criado um banco do projeto nem instalado o Docker.

Instale Node compatível com `package.json` (mínimo 18.19), pnpm 10.32.1, PostgreSQL e Redis. Provisionar um banco local persistente evita perder as contas ao trocar de sessão. Para transportar contas, organizações e histórico existentes, restaure um backup do banco e leve as evidências do volume ou bucket correspondente. O ambiente anterior usava um banco local `sentinel_preview` em um cluster temporário. Processos de localhost e dados desse cluster não acompanham a cópia do código.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium --only-shell
```

Exporte a configuração em cada terminal conforme [.env.example](.env.example). Exemplo com um PostgreSQL local já provisionado. Substitua as credenciais ilustrativas pelas do seu ambiente.

```sh
export DATABASE_URL='postgresql://sentinel:sentinel@127.0.0.1:5432/sentinel?schema=public'
export REDIS_URL='redis://127.0.0.1:6379/0'
export APP_ORIGIN='http://localhost:3000'
export SENTINEL_API_URL='http://127.0.0.1:3001'
export RUN_ARTIFACT_DIR="$PWD/artifacts/private-runs"
export ALPHA_INVITE_ONLY=false
pnpm db:generate
pnpm db:migrate
```

Inicie os serviços em terminais separados, com as variáveis correspondentes carregadas:

| Terminal | Comando |
| --- | --- |
| API | `npm run api:dev` |
| Worker | `npm run worker:dev` |
| Interface | `npm run site:dev` |

Abra [Planos](http://localhost:3000/planos), [Entrar](http://localhost:3000/entrar), [Criar conta](http://localhost:3000/cadastro) ou [Painel](http://localhost:3000/painel).

- O Vite sozinho serve páginas públicas. Login precisa de API e PostgreSQL. Execuções também precisam de Redis, worker e Chromium.
- Se o banco for novo, crie uma conta ou restaure o backup. Uma conta da sessão anterior pode não existir neste banco.
- Em desenvolvimento HTTP, a API aceita `localhost` e `127.0.0.1` na porta configurada. Para outra porta, ajuste `APP_ORIGIN`. Em produção, use a origem HTTPS exata. Use o mesmo endereço durante cadastro e login para manter os cookies.
- Verifique `/api/v1/health` para o banco e `/api/v1/health/ready` para o worker. Use o mesmo `PLAYWRIGHT_BROWSERS_PATH` na instalação e no worker se definir essa variável.
- IA e S3 são opcionais em desenvolvimento. Configure segredos somente no servidor. Se usar disco, API e worker devem compartilhar o mesmo `RUN_ARTIFACT_DIR`. Convites e atribuição de planos estão documentados no README.
- Leve código, lockfile, migrações, contexto, briefing e skills. Reinstale dependências no novo computador. Não copie chaves para o Git nem reutilize caminhos absolutos e portas temporárias da máquina anterior. Inclua os arquivos novos na cópia ou no commit que for transportar.

## Como validar a continuação

1. Rode `npm run typecheck` e `npm run build`.
2. Com Chromium instalado, rode `npm test`. Para testar o motor isolado, use `npm run run:fixture -- tests/fixtures/passing.json` e depois `npm run run:fixture -- tests/fixtures/defective.json`. A segunda deve registrar falha de asserção e sair com código 1.
3. Use **PostgreSQL e Redis descartáveis**, separados do banco que você quer preservar. Aplique as migrações e rode os testes pertinentes entre `test:api`, `test:runs`, `test:schedules`, `test:invites` e `test:health`. Evite rodar suítes com workers diferentes no mesmo ambiente de teste simultaneamente.
4. Para `npm run test:web`, configure `WEB_TEST_URL` e `DATABASE_URL` do ambiente de teste, inicie API, worker e Vite e faça o teste apontar para os mesmos artefatos. Ele cria e remove contas e organizações de teste. Use `WEB_TEST_SCREENSHOTS` se quiser guardar capturas da validação.
5. Neste Windows, a checagem de tipos, o build e os 16 testes locais passaram, incluindo Chromium e Stripe/GitHub simulados. Repita no Linux. A validação com PostgreSQL e Redis reais não foi executada nesta máquina.

## Fase 5 — estado atual

O catálogo, as cotas e os limites de projetos estão implementados. A cobrança em
sandbox usa Stripe Checkout embutido e webhook assinado. Os testes simulados
cobrem ativação, reenvio e cancelamento. Um pagamento real de teste depende da
conta Stripe sandbox, dos preços e da configuração local descrita no README.

A GitHub App aceita deploys bem-sucedidos de repositórios autorizados, executa
o roteiro salvo do Study Lab e registra o commit. O proprietário pode vincular,
pausar e retomar no painel. O relatório consulta pull requests e permite a
publicação manual de Check Runs a proprietários e administradores. A validação
com uma instalação GitHub de teste e webhook HTTPS continua pendente.

A página /documentacao descreve o primeiro teste, e o painel orienta a criação
do primeiro projeto. As sondagens de saúde e as métricas privadas de fila já
estão disponíveis. A configuração e a validação dos alertas dependem do
ambiente de operação.

Para validar com PostgreSQL e Redis descartáveis, use serviços de teste separados. Se preferir contêineres, consulte o ambiente Docker
Compose documentado no README. Aplique as migrações apenas no banco preparado
para testes. Preserve o Study Lab como alvo da validação.

## Restrições do executor e critério de entrega

- A aplicação só executa o **Study Lab** controlado hoje. O **NEON** é um alvo potencial do briefing. Depende de autorização confirmada, ambiente apropriado e ações permitidas. Não execute testes contra ele por padrão nem use dados reais de estudantes.
- URLs externas dependem das proteções da seção 28, incluindo prova de autorização, validação de DNS e redirecionamentos, controle de egress e isolamento do navegador. Não amplie a execução para alvos externos apenas com validação de string.
- Mantenha a autorização por organização no backend, o schema fechado e as evidências verificáveis. IA não executa código arbitrário. Não envie credenciais, capturas ou logs brutos ao provedor.
- Faça uma entrega verificável por vez. Informe arquivos ou caminhos relevantes, comandos, variáveis necessárias, resultados reais e limites. Evite chamar interface provisória ou validação local de produção pronta.
