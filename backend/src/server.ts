import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { validateEnv } from './config/env.js';
import { createApp } from './app.js';
import { connectMongo } from './data/mongo.js';
import { logger } from './config/logger.js';

dotenv.config();

async function startServer() {
  const env = validateEnv();
  await connectMongo();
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
