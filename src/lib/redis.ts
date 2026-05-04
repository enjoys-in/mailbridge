import Redis from 'ioredis';
import type winston from 'winston';

export class RedisManager {
  private client: Redis | null = null;

  constructor(
    private readonly url: string,
    private readonly logger: winston.Logger,
  ) {}

  getClient(): Redis {
    if (!this.client) {
      this.client = new Redis(this.url, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        retryStrategy: (times) => Math.min(times * 200, 5000),
      });
      this.client.on('connect', () => this.logger.info('Redis connected'));
      this.client.on('error', (err) => this.logger.error('Redis error', { error: err.message }));
    }
    return this.client;
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.client = null;
    }
  }
}
