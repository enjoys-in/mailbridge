import type winston from 'winston';
import type { IJobQueue } from '@/lib/queue';
import type { EmailJob, SendEmailParams, UserContext } from '@/types';
import type { ProviderConfig } from '@/services/providers/types';
import { randomUUID } from 'crypto';

export class EmailQueue {
  constructor(
    private readonly queue: IJobQueue<EmailJob>,
    private readonly maxRetries: number,
    private readonly retryDelayMs: number,
    private readonly logger: winston.Logger,
  ) {}

  async enqueue(user: UserContext, params: SendEmailParams, providerConfig?: ProviderConfig): Promise<string> {
    const jobId = randomUUID();
    const job: EmailJob = { id: jobId, user, params, providerConfig, attempts: 0, createdAt: Date.now() };

    await this.queue.enqueue('send-email', job, {
      jobId,
      attempts: this.maxRetries,
      backoff: { type: 'exponential', delay: this.retryDelayMs },
    });

    this.logger.info('Email job enqueued', { jobId, to: params.to, user: user.userId });
    return jobId;
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}
