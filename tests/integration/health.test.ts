import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createApi } from '../../apps/api/application.js';
import { startRunWorker } from '../../apps/worker/queued-runs.js';

test('readiness degrades without a recent worker heartbeat and recovers on restart', { timeout: 60000 }, async () => {
  assert.ok(process.env.DATABASE_URL);
  const redis = process.env.REDIS_URL;
  assert.ok(redis);
  const service = 'browser-runner';
  const { app, database } = await createApi(undefined, 'test');
  let closeWorker: (() => Promise<void>) | undefined;
  try {
    await database.workerHeartbeat.deleteMany({ where: { service } });
    const server = await app.listen(0, '127.0.0.1');
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/v1/health';
    assert.equal((await fetch(base + '/live')).status, 200);
    const missing = await fetch(base + '/ready');
    assert.equal(missing.status, 503);
    assert.deepEqual(await missing.json(), { status: 'degraded', code: 'WORKER_UNAVAILABLE' });

    async function waitForWorker() {
      const deadline = Date.now() + 15000;
      do {
        const response = await fetch(base + '/ready');
        if (response.status === 200) return;
        await delay(150);
      } while (Date.now() < deadline);
      assert.fail('No heartbeat was published by the worker');
    }

    closeWorker = await startRunWorker(database, redis);
    await waitForWorker();
    await closeWorker();
    closeWorker = undefined;
    await database.workerHeartbeat.update({
      where: { service }, data: { observedAt: new Date(Date.now() - 31000) },
    });
    assert.equal((await fetch(base + '/ready')).status, 503);
    assert.equal((await fetch(base + '/live')).status, 200);

    closeWorker = await startRunWorker(database, redis);
    await waitForWorker();
  } finally {
    try {
      await closeWorker?.();
      await database.workerHeartbeat.deleteMany({ where: { service } });
    } finally {
      await app.close();
      await database.$disconnect();
    }
  }
});
