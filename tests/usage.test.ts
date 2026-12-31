import assert from 'node:assert/strict';
import test from 'node:test';
import { loadExecutionLimits, utcMonth } from '../packages/database/run-admission.js';

test('uses UTC calendar boundaries, including year rollover and timezone offsets', () => {
  const december = utcMonth(new Date('2026-12-31T23:59:59Z'));
  assert.equal(december.start.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(december.end.toISOString(), '2027-01-01T00:00:00.000Z');
  const january = utcMonth(new Date('2026-12-31T21:00:00-03:00'));
  assert.equal(january.start.toISOString(), '2027-01-01T00:00:00.000Z');
});

test('validates configured positive execution limits', () => {
  assert.deepEqual(loadExecutionLimits({}), { monthly: 20, pending: 2 });
  assert.deepEqual(loadExecutionLimits({ RUN_MONTHLY_LIMIT: '100', RUN_PENDING_LIMIT: '4' }), {
    monthly: 100, pending: 4,
  });
  assert.throws(() => loadExecutionLimits({ RUN_MONTHLY_LIMIT: '0' }));
});
