import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { assignExecutionPlan, saveExecutionPlan } from '../../packages/database/execution-plans.js';
import { issueInvite } from '../../packages/database/alpha-invites.js';
import { createArtifactStore } from '../../packages/shared/artifact-store.js';
import { chromium, type Page } from 'playwright';

test('dashboard onboards two isolated accounts and displays real browser evidence', { timeout: 120_000 }, async () => {
  const base = process.env.WEB_TEST_URL;
  assert.ok(base && process.env.DATABASE_URL, 'Set WEB_TEST_URL and point DATABASE_URL at its test database');
  const database = new PrismaClient();
  const browser = await chromium.launch();
  const marker = randomUUID().slice(0, 8);
  const planSlug = 'web-fixture-' + marker;
  const email = (label: string) => label + '+' + marker + '@example.test';
  const organization = (label: string) => 'Workspace ' + label + ' ' + marker;

  async function onboard(page: Page, label: string) {
    await page.goto(new URL('/cadastro', base).href);
    await page.getByLabel('Email').fill(email(label));
    await page.getByLabel('Senha').fill('dashboard fixture password');
    if (process.env.WEB_TEST_INVITES === 'true') {
      const invitation = await issueInvite(database, email(label), '1');
      await page.getByLabel('Código do convite').fill(invitation.code);
    }
    await page.getByRole('button', { name: 'Criar conta', exact: true }).click();
    await page.getByLabel('Nome da organização').fill(organization(label));
    await page.getByRole('button', { name: 'Criar organização', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir projetos' }).waitFor();
  }

  try {
    const publicPage = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await publicPage.goto(base);
    await publicPage.getByRole('heading', { name: 'Teste antes de publicar.' }).waitFor();
    assert.equal(await publicPage.locator('[data-depth]').evaluate((panel) => getComputedStyle(panel).transform), 'none');
    const captures = process.env.WEB_TEST_SCREENSHOTS;
    if (captures) {
      await mkdir(captures, { recursive: true });
      await publicPage.screenshot({ path: captures + '/site-desktop.png', fullPage: true });
    }
    await publicPage.setViewportSize({ width: 390, height: 844 });
    assert.equal(await publicPage.evaluate(() => document.documentElement.scrollWidth), 390);
    if (captures) await publicPage.screenshot({ path: captures + '/site-mobile.png', fullPage: true });
    await publicPage.getByRole('link', { name: 'Ver planos', exact: true }).first().click();
    await publicPage.getByRole('heading', { name: 'Pagamento' }).waitFor();
    assert.equal(await publicPage.getByText('[A PREENCHER]', { exact: true }).count(), 2);
    assert.equal(await publicPage.evaluate(() => document.documentElement.scrollWidth), 390);
    const comparison = publicPage.getByRole('table');
    for (const [name, value] of [['Free', 'US$ 0'], ['Indie', 'US$ 19'], ['Startup', 'US$ 49'], ['Team', 'US$ 149'], ['Enterprise', 'Sob consulta']]) {
      await comparison.getByRole('row').filter({ has: publicPage.getByRole('rowheader', { name, exact: true }) })
        .getByRole('cell', { name: value, exact: true }).waitFor();
    }
    for (const path of ['/recursos', '/como-funciona', '/documentacao', '/novidades', '/sobre', '/contato', '/privacidade', '/termos', '/seguranca']) {
      await publicPage.goto(new URL(path, base).href);
      await publicPage.locator('main h1').waitFor();
      assert.notEqual(await publicPage.locator('main h1').textContent(), 'Página não encontrada', path);
    }
    await publicPage.close();
    const animatedPage = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' });
    await animatedPage.goto(base);
    await animatedPage.waitForFunction(() => {
      const panel = document.querySelector<HTMLElement>('[data-depth]');
      return Boolean(panel?.style.transform);
    });
    await animatedPage.close();

    const owner = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    await onboard(owner, 'owner');
    const ownerOrganization = await database.organization.findFirstOrThrow({ where: { name: organization('owner') } });
    await saveExecutionPlan(database, { slug: planSlug, name: 'Plano de teste', monthlyLimit: 8, pendingLimit: 2, projectLimit: 3 });
    await assignExecutionPlan(database, ownerOrganization.id, planSlug);
    await owner.getByRole('button', { name: 'Abrir projetos' }).click();
    await owner.getByRole('button', { name: 'Novo projeto', exact: true }).click();
    await owner.getByLabel('Nome do projeto').fill('Study Lab QA');
    await owner.getByLabel('Descrição').fill('Controlled study session workflow');
    await owner.getByRole('button', { name: 'Criar projeto', exact: true }).click();
    await owner.getByRole('button', { name: 'Novo teste', exact: true }).click();
    const editor = owner.getByLabel('Roteiro de teste (JSON)');
    if (process.env.WEB_TEST_AI === 'true') {
      await owner.getByLabel('Descreva o teste para a IA').fill('Responda quatro e confira o relatório no cenário com defeito.');
      await owner.getByRole('button', { name: 'Gerar rascunho' }).click();
      await owner.getByText('Revise o roteiro gerado. Salve quando estiver pronto para executar.').waitFor();
      assert.equal(JSON.parse(await editor.inputValue()).steps[0].url, '/defective');
      await owner.getByText('Nenhum roteiro salvo.').waitFor();
    } else {
      const plan = JSON.parse(await editor.inputValue());
      plan.steps[0].url = '/defective';
      plan.timeoutMs = 45000;
      await editor.fill(JSON.stringify(plan, null, 2));
    }
    await owner.getByRole('button', { name: 'Salvar teste', exact: true }).click();
    await owner.getByRole('button', { name: 'Agendar teste', exact: true }).click();
    await owner.getByLabel('Primeira execução (UTC)').fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    await owner.getByRole('button', { name: 'Salvar agendamento', exact: true }).click();
    await owner.getByRole('button', { name: 'Pausar agendamento', exact: true }).click();
    await owner.getByText('Agendamento pausado', { exact: false }).waitFor();
    await owner.getByRole('button', { name: 'Retomar agendamento', exact: true }).click();
    await owner.getByRole('button', { name: 'Pausar agendamento', exact: true }).waitFor();
    await owner.getByRole('button', { name: 'Executar teste', exact: true }).click();
    const report = owner.getByRole('region', { name: 'Detalhes da execução' });
    await report.getByText('Falhou', { exact: true }).first().waitFor({ timeout: 60000 });
    await report.getByText('"Session complete"', { exact: true }).waitFor();
    if (process.env.WEB_TEST_FAILURE_AI === 'true') {
      await report.getByRole('button', { name: 'Analisar falha' }).click();
      await report.getByText(/Confirme com a especificação/).waitFor();
      await report.getByText('"Session complete"', { exact: true }).waitFor();
    }
    const screenshot = report.getByRole('img', { name: /Captura do navegador/ });
    await screenshot.waitFor();
    assert.equal(await screenshot.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      return image.naturalWidth;
    }), 1280);
    const imageUrl = await screenshot.getAttribute('src');
    assert.ok(imageUrl);
    await owner.getByRole('cell', { name: 'Falhou', exact: true }).waitFor();
    if (process.env.WEB_TEST_SCREENSHOTS) {
      const directory = process.env.WEB_TEST_SCREENSHOTS;
      await mkdir(directory, { recursive: true });
      await owner.screenshot({ path: directory + '/dashboard-report.png', fullPage: true });
      await owner.setViewportSize({ width: 390, height: 844 });
      await owner.screenshot({ path: directory + '/dashboard-mobile.png', fullPage: true });
      assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), 390);
      await owner.setViewportSize({ width: 320, height: 720 });
      assert.equal(await owner.evaluate(() => document.documentElement.scrollWidth), 320);
    }

    const outsider = await browser.newPage();
    await onboard(outsider, 'outsider');
    await outsider.getByRole('button', { name: 'Projetos', exact: true }).click();
    await outsider.getByText('Nenhum projeto cadastrado.', { exact: true }).waitFor();
    assert.equal((await outsider.request.get(new URL(imageUrl, base).href)).status(), 404);
    await owner.getByRole('button', { name: 'Sair', exact: true }).click();
    await owner.getByRole('heading', { name: 'Crie sua conta' }).waitFor();
    await owner.goto(new URL('/entrar', base).href);
    await owner.getByRole('heading', { name: 'Entre no SentinelQA' }).waitFor();
    await owner.getByLabel('Email').fill(email('owner'));
    await owner.getByLabel('Senha').fill('dashboard fixture password');
    await owner.getByRole('button', { name: 'Entrar', exact: true }).click();
    await owner.getByRole('button', { name: 'Execuções', exact: true }).click();
    await owner.getByRole('cell', { name: 'Falhou', exact: true }).waitFor();
    await owner.getByRole('button', { name: 'Notificações', exact: true }).click();
    await owner.getByText('Teste falhou', { exact: true }).waitFor();
    await owner.getByRole('button', { name: 'Marcar como lida', exact: true }).click();
    await owner.getByText(/· Lida$/).waitFor();
    await owner.getByRole('button', { name: 'Ver execução', exact: true }).click();
    await owner.getByRole('region', { name: 'Detalhes da execução' }).getByText('"Session complete"', { exact: true }).waitFor();
    await owner.getByRole('region', { name: 'Detalhes da execução' }).getByRole('button', { name: 'Enviar feedback' }).click();
    const linkedRun = await owner.getByLabel('Execução vinculada').inputValue();
    assert.ok(linkedRun);
    await owner.getByLabel('Mensagem', { exact: true }).fill('O título do relatório precisa ser conferido.');
    await owner.getByRole('button', { name: 'Enviar feedback', exact: true }).click();
    await owner.getByText('Feedback enviado.', { exact: true }).waitFor();
    await owner.getByRole('button', { name: 'Marcar como revisado' }).click();
    await owner.getByText(/· Revisado$/).waitFor();
    await owner.getByRole('button', { name: 'Visão geral', exact: true }).click();
    await owner.getByText('0%', { exact: true }).waitFor();
    await owner.getByRole('region', { name: 'Uso da organização' }).getByText('1 de 8 execuções', { exact: true }).waitFor();
    await owner.getByText('Plano: Plano de teste', { exact: true }).waitFor();
    await owner.getByText('Até 3 projetos ativos no plano', { exact: true }).waitFor();
    await owner.getByRole('region', { name: 'Uso da organização' }).getByText('Fila conectada', { exact: true }).waitFor();
  } finally {
    try {
      await browser.close();
      const organizations = await database.organization.findMany({
        where: { name: { in: [organization('owner'), organization('outsider')] } },
        select: { id: true },
      });
      const ids = organizations.map(({ id }) => id);
      const store = createArtifactStore();
      try {
        const artifacts = await database.executionArtifact.findMany({ where: { organizationId: { in: ids } } });
        for (const artifact of artifacts) await store.remove(artifact);
      } finally {
        store.close();
      }
      await database.executionArtifact.deleteMany({ where: { organizationId: { in: ids } } });
      await database.testRun.deleteMany({ where: { organizationId: { in: ids } } });
      await database.organization.deleteMany({ where: { id: { in: ids } } });
      await database.executionPlan.deleteMany({ where: { slug: planSlug } });
      await database.alphaInvite.deleteMany({ where: { email: { in: [email('owner'), email('outsider')] } } });
      await database.user.deleteMany({ where: { email: { in: [email('owner'), email('outsider')] } } });
    } finally {
      await database.$disconnect();
    }
  }
});
