import { resolve } from 'node:path';
import { z } from 'zod';

const uuid = z.string().uuid();

export function runDirectory(runId: string, attemptId: string) {
  return resolve(process.env.RUN_ARTIFACT_DIR ?? 'artifacts/private-runs',
    uuid.parse(runId), uuid.parse(attemptId));
}

export function screenshotPath(runId: string, attemptId: string, position: number) {
  const step = z.number().int().min(1).max(50).parse(position);
  return resolve(runDirectory(runId, attemptId), 'step-' + step + '.png');
}
