import type winston from 'winston';
import type { IJobWorker, JobData, JobProcessor } from '@/lib/queue';
import type { EmailJob } from '@/types';
import type { AnalyticsService } from '@/services/analytics';
import type { ProviderFactory } from '@/services/providers/factory';

export class EmailWorker {
  constructor(
    private readonly worker: IJobWorker<EmailJob>,
    private readonly providerFactory: ProviderFactory,
    private readonly analytics: AnalyticsService,
    private readonly logger: winston.Logger,
  ) {
    this.worker.on({
      completed: (jobId) => this.logger.info('Email job completed', { jobId }),
      failed: (jobId, err, attempts) =>
        this.logger.error('Email job failed', { jobId, error: err.message, attempts }),
      error: (err) => this.logger.error('Worker error', { error: err.message }),
    });

    this.logger.info('Email worker started');
  }

  /** Creates a processor that resolves the provider from job data */
  static createProcessor(
    providerFactory: ProviderFactory,
    analytics: AnalyticsService,
    logger: winston.Logger,
  ): JobProcessor<EmailJob> {
    return async (job: JobData<EmailJob>) => {
      const { user, params, providerConfig } = job.data;
      const provider = providerConfig
        ? providerFactory.create(providerConfig)
        : providerFactory.createDefault();

      logger.info('Processing email job', {
        jobId: job.id, to: params.to,
        provider: providerConfig?.provider || 'unosend',
        attempt: job.attemptsMade + 1,
      });

      const result = await provider.send(params);
      if (!result.success) {
        await analytics.recordFailed(user);
        throw new Error(result.error || 'Email send failed');
      }
      await analytics.recordSent(user);
    };
  }

  async close(): Promise<void> {
    await this.worker.close();
    this.logger.info('Email worker stopped');
  }
}
