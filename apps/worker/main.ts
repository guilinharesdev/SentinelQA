import { PrismaClient } from '@prisma/client';
import { startRunWorker } from './queued-runs.js';

const database = new PrismaClient();
await database.$connect();
try {
  const close = await startRunWorker(database, process.env.REDIS_URL ?? 'redis://127.0.0.1:6379/0');
  let stopping = false;
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    try {
      await close();
    } finally {
      await database.$disconnect();
    }
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void shutdown().catch((error: unknown) => {
        console.error('Worker shutdown failed', error);
        process.exitCode = 1;
      });
    });
  }
} catch (error) {
  await database.$disconnect();
  throw error;
}
