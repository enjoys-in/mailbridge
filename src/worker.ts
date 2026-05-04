import { AppConfig } from '@/config';
import { createLogger } from '@/lib/logger';
import { type IKeyValueStore, createStore } from '@/lib/store';
import { RedisStore } from '@/lib/store/redis-store';
import { createJobQueue, createJobWorker } from '@/lib/queue';
import { AnalyticsService } from '@/services/analytics';
import { ProviderFactory } from '@/services/providers/factory';
import { EmailWorker } from '@/queue/email-worker';
import type { EmailJob } from '@/types';

/**
 * Standalone email worker process.
 *
 * Run separately from the bot:
 *   bun dist/worker.js
 *
 * Shares the same storage + queue backends as the main app.
 */
function main(): void {
  const config = new AppConfig();
  const logger = createLogger(config);

  logger.info('Starting Unosend Worker...', { env: config.nodeEnv });

  // --- Storage ---
  const store: IKeyValueStore = createStore(config.storageBackend, logger, {
    redisUrl: config.storageBackend === 'redis' ? config.redisUrl : undefined,
    rocksdbPath: config.rocksdbPath,
  });

  // --- Services needed by the worker ---
  const analytics = new AnalyticsService(store);
  const providerFactory = new ProviderFactory(logger, config.unosendApiKey, config.unosendApiUrl);

  // --- Queue ---
  const redisConn = store instanceof RedisStore ? store.getRawClient() : undefined;
  const queueOpts = {
    queueName: 'unosend-email',
    redisConnection: redisConn,
    sqlitePath: config.sqliteQueuePath,
    removeOnComplete: config.queueRemoveOnComplete,
    removeOnFail: config.queueRemoveOnFail,
    concurrency: config.queueConcurrency,
    limiter: { max: config.queueRateMax, duration: config.queueRateDurationMs },
  };

  const jobQueue = createJobQueue<EmailJob>(config.queueBackend, queueOpts);
  const processor = EmailWorker.createProcessor(providerFactory, analytics, logger);
  const jobWorker = createJobWorker<EmailJob>(config.queueBackend, processor, queueOpts, jobQueue);
  const emailWorker = new EmailWorker(jobWorker, providerFactory, analytics, logger);

  logger.info('Unosend Worker ready', {
    storage: config.storageBackend,
    queue: config.queueBackend,
    concurrency: config.queueConcurrency,
  });

  // --- Graceful shutdown ---
  const shutdown = async () => {
    logger.info('Shutting down worker...');
    await emailWorker.close();
    await jobQueue.close();
    await store.close();
    logger.info('Worker stopped');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection', { error: reason }));
  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { error: err.message });
    void shutdown();
  });
}

main();
