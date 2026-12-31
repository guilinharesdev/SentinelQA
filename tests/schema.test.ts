import assert from 'node:assert/strict';
import test from 'node:test';
import { planSchema } from '../packages/test-schema/index.js';

function plan(step: unknown) {
  return { schemaVersion: '1.0', name: 'Schema validation', steps: [step] };
}

test('permits fixture-relative navigation and strict semantic targets', () => {
  assert.equal(planSchema.safeParse(plan({ action: 'navigate', url: '/defective?q=1#report' })).success, true);
  assert.equal(planSchema.safeParse(plan({ action: 'click', target: { role: 'button', name: 'Finish session' } })).success, true);
});

test('rejects cross-origin and ambiguous URL representations', () => {
  for (const url of ['https://example.com', '//example.com', '/\\example.com', '/\texample.com', ' /']) {
    assert.equal(planSchema.safeParse(plan({ action: 'navigate', url })).success, false, url);
  }
});

test('rejects arbitrary code, unknown fields, ambiguous targets and unbounded plans', () => {
  for (const step of [
    { action: 'evaluate', script: 'document.title' },
    { action: 'click', target: { text: 'Finish', testId: 'finish' } },
    { action: 'navigate', url: '/', timeoutMs: 100000 },
  ]) {
    assert.equal(planSchema.safeParse(plan(step)).success, false);
  }
  const step = { action: 'navigate', url: '/' };
  assert.equal(planSchema.safeParse({ ...plan(step), timeoutMs: 60001 }).success, false);
  assert.equal(planSchema.safeParse({ ...plan(step), steps: Array(51).fill(step) }).success, false);
});
