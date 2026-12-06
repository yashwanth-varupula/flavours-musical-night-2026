import { createApp } from './app.js';
import {
  connectDatabase,
  disconnectDatabase,
  ensureDatabaseInitialized,
} from './config/db.js';
import { assertRequiredEnv, env } from './config/env.js';
import { ensureDefaultEvent } from './services/seedService.js';

async function bootstrap() {
  assertRequiredEnv();
  const conn = await connectDatabase();
  const dbName = conn.connection.db?.databaseName ?? 'flavours_musical_night';
  console.log('MongoDB Connected Successfully.');
  console.log(`Database: ${dbName}`);
  console.log(`Connection Status: ${conn.connection.readyState === 1 ? 'ACTIVE' : 'INACTIVE'}`);

  await ensureDatabaseInitialized();
  await ensureDefaultEvent();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`Flavours Musical Night 2026 API running on port ${env.port}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}. Closing server and MongoDB connection...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(async () => {
      await disconnectDatabase();
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', (err as Error).message);
  process.exit(1);
});
