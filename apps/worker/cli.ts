import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { runFixture } from '../../packages/test-engine/index.js';
import { planSchema } from '../../packages/test-schema/index.js';

async function main() {
  const [planPath, ...extra] = process.argv.slice(2);
  if (!planPath || extra.length) throw new Error('Usage: pnpm run:fixture <plan.json>');
  const plan = planSchema.parse(JSON.parse(await readFile(planPath, 'utf8')));
  const root = resolve('artifacts');
  await mkdir(root, { recursive: true, mode: 0o700 });
  const output = await mkdtemp(join(root, 'run-'));
  const report = await runFixture(plan, output);
  const reportPath = join(output, 'report.json');
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(report.status + ' ' + reportPath);
  process.exitCode = report.status === 'passed' ? 0 : report.status === 'failed' ? 1 : 2;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});
