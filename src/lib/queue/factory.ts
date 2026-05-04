import type Redis from 'ioredis';
import type { IJobQueue, IJobWorker, JobProcessor } from './types';
import { BullMQJobQueue, BullMQJobWorker } from './bullmq-queue';
import { SQLiteJobQueue, SQLiteJobWorker } from './sqlite-queue';

export type QueueBackend = 'bullmq' | 'sqlite';

export interface QueueFactoryOptions {
  queueName: string;
  redisConnection?: Redis;
  sqlitePath?: string;
  removeOnComplete?: number;
  removeOnFail?: number;
  concurrency?: number;
  limiter?: { max: number; duration: number };
}

export function createJobQueue<T>(
  backend: QueueBackend,
  opts: QueueFactoryOptions,
): IJobQueue<T> {
  switch (backend) {
    case 'bullmq': {
      if (!opts.redisConnection) throw new Error('Redis connection required for BullMQ');
      return new BullMQJobQueue<T>(opts.queueName, {
        connection: opts.redisConnection,
        removeOnComplete: opts.removeOnComplete,
        removeOnFail: opts.removeOnFail,
      });
    }
    case 'sqlite':
      return new SQLiteJobQueue<T>(opts.sqlitePath || './data/unosend-queue.db');

    default:
      throw new Error(`Unknown queue backend: ${backend}`);
  }
}

export function createJobWorker<T>(
  backend: QueueBackend,
  processor: JobProcessor<T>,
  opts: QueueFactoryOptions,
  queue?: IJobQueue<T>,
): IJobWorker<T> {
  switch (backend) {
    case 'bullmq': {
      if (!opts.redisConnection) throw new Error('Redis connection required for BullMQ');
      return new BullMQJobWorker<T>(opts.queueName, processor, {
        connection: opts.redisConnection,
        concurrency: opts.concurrency,
        limiter: opts.limiter,
      });
    }
    case 'sqlite': {
      const db = queue instanceof SQLiteJobQueue ? queue.getDb() : undefined;
      const path = db ? db : (opts.sqlitePath || './data/unosend-queue.db');
      return new SQLiteJobWorker<T>(path, processor, opts.concurrency);
    }
    default:
      throw new Error(`Unknown queue backend: ${backend}`);
  }
}
