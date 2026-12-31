import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runFixture } from '../packages/test-engine/index.js';

async function execute(file: string) {
  const directory = await mkdtemp(join(tmpdir(), 'sentinel-engine-'));
  try {
    const plan = JSON.parse(await readFile(new URL('./fixtures/' + file, import.meta.url), 'utf8'));
    const report = await runFixture(plan, directory);
    const screenshot = report.steps.at(-1)?.screenshot;
    const evidence = screenshot ? await readFile(join(directory, screenshot)) : undefined;
    return { report, evidence };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('Chromium completes the practice flow and captures a screenshot', async () => {
  const { report, evidence } = await execute('passing.json');
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(report.steps.length, 6);
  assert.equal(report.steps[4].actual, 'Performance report');
  assert.equal(evidence?.subarray(1, 4).toString(), 'PNG');
});

test('Chromium reproduces the seeded defect with the observed mismatch and evidence', async () => {
  for (let repetition = 0; repetition < 2; repetition++) {
    const { report, evidence } = await execute('defective.json');
    assert.equal(report.status, 'failed', JSON.stringify(report));
    assert.equal(report.steps.length, 5);
    assert.equal(report.steps[4].expected, 'Performance report');
    assert.equal(report.steps[4].actual, 'Session complete');
    assert.equal(evidence?.subarray(1, 4).toString(), 'PNG');
  }
});
