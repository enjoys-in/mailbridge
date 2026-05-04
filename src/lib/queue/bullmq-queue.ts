import { Queue, Worker, type Job } from 'bullmq';
import type Redis from 'ioredis';
import type { IJobQueue, IJobWorker, JobOptions, JobData, JobProcessor, JobEventHandler } from './types';

export interface BullMQOptions {
  connection: Redis;
  removeOnComplete?: number;
  removeOnFail?: number;
  concurrency?: number;
  limiter?: { max: number; duration: number };
}

export class BullMQJobQueue<T> implements IJobQueue<T> {
  private queue: Queue;

  constructor(
    private readonly queueName: string,
    private readonly opts: BullMQOptions,
  ) {
    this.queue = new Queue(queueName, {
      connection: opts.connection,
      defaultJobOptions: {
        removeOnComplete: opts.removeOnComplete ? { count: opts.removeOnComplete } : undefined,
        removeOnFail: opts.removeOnFail ? { count: opts.removeOnFail } : undefined,
      },
    });
  }

  async enqueue(name: string, data: T, options?: JobOptions): Promise<string> {
    const job = await this.queue.add(name, data, {
      jobId: options?.jobId,
      attempts: options?.attempts,
      backoff: options?.backoff,
    });
    return job.id || options?.jobId || '';
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}

export class BullMQJobWorker<T> implements IJobWorker<T> {
  private worker: Worker<T>;

  constructor(
    queueName: string,
    processor: JobProcessor<T>,
    opts: BullMQOptions,
  ) {
    this.worker = new Worker<T>(
      queueName,
      (job: Job<T>) => processor({
        id: job.id || '',
        data: job.data,
        attemptsMade: job.attemptsMade,
      }),
      {
        connection: opts.connection,
        concurrency: opts.concurrency,
        limiter: opts.limiter,
      },
    );
  }

  on(events: JobEventHandler): void {
    if (events.completed) {
      const cb = events.completed;
      this.worker.on('completed', (job) => cb(job.id || ''));
    }
    if (events.failed) {
      const cb = events.failed;
      this.worker.on('failed', (job, err) => cb(job?.id || '', err, job?.attemptsMade || 0));
    }
    if (events.error) {
      this.worker.on('error', events.error);
    }
  }

  async close(): Promise<void> {
    await this.worker.close();
  }
}
