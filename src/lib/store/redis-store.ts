import Redis from 'ioredis';
import type winston from 'winston';
import type { IKeyValueStore, IPipelineChain, IScanResult } from './types';

export class RedisStore implements IKeyValueStore {
  private client: Redis;

  constructor(url: string, private readonly logger: winston.Logger) {
    this.client = new Redis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      retryStrategy: (times) => Math.min(times * 200, 5000),
    });
    this.client.on('connect', () => this.logger.info('Redis connected'));
    this.client.on('error', (err) => this.logger.error('Redis error', { error: err.message }));
  }

  /** Expose raw ioredis client for BullMQ compatibility */
  getRawClient(): Redis { return this.client; }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) await this.client.set(key, value, 'EX', ttlSeconds);
    else await this.client.set(key, value);
  }

  async del(key: string): Promise<number> {
    return this.client.del(key);
  }

  async hget(key: string, field: string): Promise<string | null> {
    return this.client.hget(key, field);
  }

  async hset(key: string, field: string, value: string): Promise<void> {
    await this.client.hset(key, field, value);
  }

  async hmset(key: string, data: Record<string, string>): Promise<void> {
    await this.client.hmset(key, data);
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(key);
  }

  async hincrby(key: string, field: string, increment: number): Promise<number> {
    return this.client.hincrby(key, field, increment);
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.client.zadd(key, score.toString(), member);
  }

  async zcard(key: string): Promise<number> {
    return this.client.zcard(key);
  }

  async zrange(key: string, start: number, stop: number, withScores?: boolean): Promise<string[]> {
    if (withScores) return this.client.zrange(key, start, stop, 'WITHSCORES');
    return this.client.zrange(key, start, stop);
  }

  async zremrangebyscore(key: string, min: number | string, max: number | string): Promise<number> {
    return this.client.zremrangebyscore(key, min, max);
  }

  async keys(pattern: string): Promise<string[]> {
    return this.client.keys(pattern);
  }

  async scan(cursor: string, pattern: string, count: number): Promise<IScanResult> {
    const [next, keys] = await this.client.scan(cursor, 'MATCH', pattern, 'COUNT', count);
    return { cursor: next, keys };
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  async expire(key: string, seconds: number): Promise<void> {
    await this.client.expire(key, seconds);
  }

  pipeline(): IPipelineChain {
    const pipe = this.client.pipeline();
    const chain: IPipelineChain = {
      hincrby: (k, f, i) => { pipe.hincrby(k, f, i); return chain; },
      zremrangebyscore: (k, min, max) => { pipe.zremrangebyscore(k, min as number, max as number); return chain; },
      zcard: (k) => { pipe.zcard(k); return chain; },
      zadd: (k, s, m) => { pipe.zadd(k, s, m); return chain; },
      expire: (k, s) => { pipe.expire(k, s); return chain; },
      exec: () => pipe.exec(),
    };
    return chain;
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}
