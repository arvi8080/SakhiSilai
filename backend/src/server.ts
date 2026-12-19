import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { validateEnv } from './config/env.js';
import { createApp } from './app.js';
import { initMongoDatabase } from './data/db.js';
import { logger } from './config/logger.js';
import { bootstrapInitialAdmin } from './services/adminBootstrapService.js';

dotenv.config();

async function startServer() {
  const env = validateEnv();
  await initMongoDatabase();
  const adminBootstrapResult = await bootstrapInitialAdmin(
    env.ADMIN_NAME && env.ADMIN_EMAIL && env.ADMIN_PASSWORD
      ? { name: env.ADMIN_NAME, email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }
      : undefined
  );
  if (adminBootstrapResult !== 'skipped') {
    logger.info({ event: 'initial_admin_bootstrap', status: adminBootstrapResult });
  }
  const app = createApp(env);

  const server = app.listen(env.PORT, () => {
    logger.info({
      event: 'server_started',
      port: env.PORT,
      environment: env.NODE_ENV
    });
  });

  const shutdown = async (signal: string) => {
    logger.info({ event: 'shutdown_started', signal });
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch(error => {
  logger.fatal({ event: 'server_start_failed', err: error });
  process.exit(1);
});
