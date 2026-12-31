import { createApi } from './application.js';

const { app, database, config } = await createApi(process.env.APP_ORIGIN, process.env.NODE_ENV);
app.enableShutdownHooks();
const server = await app.listen(Number(process.env.PORT ?? 3001), config.production ? '0.0.0.0' : '127.0.0.1');
server.once('close', () => { void database.$disconnect(); });
