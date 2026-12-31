import assert from 'node:assert/strict';
import test from 'node:test';
import { draftPlan, openAiPlanningProvider } from '../packages/ai-engine/index.js';

test('adapts a structured response into deterministic fixture steps', async () => {
  const provider = openAiPlanningProvider({ apiKey: 'test-only', model: 'test-only' }, async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.equal(body.tools, undefined);
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({
        supported: true, name: 'Relatório', objective: 'Verificar a sessão.',
        steps: ['openDefective', 'chooseFour', 'finish', 'verifyReport'],
      }) }] }],
      usage: { input_tokens: 40, output_tokens: 20 },
    });
  });
  const { plan, usage } = await draftPlan(provider, 'Verifique o relatório na rota com defeito.');
  assert.deepEqual(plan.steps.at(-1), {
    action: 'assertText', target: { testId: 'report-title' }, expected: 'Performance report',
  });
  assert.deepEqual(usage, { input: 40, output: 20 });
});

test('does not send likely secrets or accept executable model output', async () => {
  let sent = false;
  const provider = {
    async propose() {
      sent = true;
      return { proposal: { supported: true, name: 'Invalid', objective: 'Invalid', steps: ['evaluate'] } };
    },
  };
  await assert.rejects(draftPlan(provider, 'Use senha: exemplo-confidencial'), { kind: 'invalid' });
  assert.equal(sent, false);
  await assert.rejects(draftPlan(provider, 'Confira se o relatório está visível.'), { kind: 'provider' });
  assert.equal(sent, true);
});

test('rejects refusals instead of returning an executable draft', async () => {
  const provider = openAiPlanningProvider({ apiKey: 'test-only', model: 'test-only' }, async () =>
    Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal' }] }] }));
  await assert.rejects(draftPlan(provider, 'Confira se o relatório está visível.'), { kind: 'provider' });
});
