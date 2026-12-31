import assert from 'node:assert/strict';
import test from 'node:test';
import { nextOccurrence } from '../packages/database/run-schedules.js';

test('keeps the UTC anchor and skips missed occurrences', () => {
  const anchor = new Date('2026-12-31T23:30:00Z');
  assert.equal(nextOccurrence(anchor, 'HOURLY', anchor).toISOString(), '2027-01-01T00:30:00.000Z');
  assert.equal(nextOccurrence(anchor, 'DAILY', new Date('2027-01-03T02:30:00Z')).toISOString(),
    '2027-01-03T23:30:00.000Z');
  assert.equal(nextOccurrence(anchor, 'WEEKLY', new Date('2026-12-30T00:00:00Z')).toISOString(), anchor.toISOString());
});
