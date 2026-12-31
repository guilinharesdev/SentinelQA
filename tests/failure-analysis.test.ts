import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeFailure, failureSignals, openAiFailureProvider } from '../packages/ai-engine/failure.js';

test('sends only aggregate evidence and predetermined options to the provider', async () => {
  const signals = failureSignals('FAILED', {
    steps: [{
      position: 4, status: 'failed', step: { action: 'assertText', target: { text: 'private-selector' } },
      actual: 'private-observed-value', expected: 'private-expected-value',
    }],
    browserErrors: ['private-console-message'],
    failedRequests: [{ path: '/private-request' }],
  });
  assert.ok(signals);
  const provider = openAiFailureProvider({ apiKey: 'fixture', model: 'fixture' }, async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.doesNotMatch(String(init?.body), /private-/);
    assert.deepEqual(JSON.parse(body.input), {
      failureCategory: 'assertion_mismatch', failedStep: 4, assertion: 'assertText',
      observedValueMissing: false, browserErrorCount: 1, failedRequestCount: 1,
    });
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({
        suggestions: ['inspectConsole', 'reviewExpectedText', 'inspectConsole'],
      }) }] }],
    });
  });
  const { analysis } = await analyzeFailure(provider, signals);
  assert.equal(analysis.failedStep, 4);
  assert.equal(analysis.suggestions.length, 2);
  assert.match(analysis.suggestions[0], /erros de navegador/);
});

test('rejects unsupported suggestions and does not infer a cause for timeouts', async () => {
  const signals = failureSignals('TIMED_OUT', { steps: [] });
  assert.ok(signals);
  assert.equal(signals.failedStep, null);
  await assert.rejects(analyzeFailure({
    async suggest() { return { proposal: { suggestions: ['inspectConsole'] } }; },
  }, signals));
  const { analysis } = await analyzeFailure({
    async suggest() { return { proposal: { suggestions: ['reviewTiming'] } }; },
  }, signals);
  assert.equal(analysis.category, 'timeout');
  assert.equal(failureSignals('FAILED', { steps: [] }), null);
});
