import type { IKeyValueStore } from '@/lib/store';
import type { RateLimitResult, UserContext } from '@/types';

const PREFIX = 'unosend:ratelimit:';

export class RateLimiter {
  constructor(
    private readonly store: IKeyValueStore,
    private readonly maxRequests: number,
    private readonly windowSeconds: number,
  ) {}

  async check(ctx: UserContext): Promise<RateLimitResult> {
    const key = `${PREFIX}${ctx.platform}:${ctx.userId}`;
    const now = Math.floor(Date.now() / 1000);
    const windowStart = now - this.windowSeconds;

    const pipeline = this.store.pipeline();
    pipeline.zremrangebyscore(key, 0, windowStart);
    pipeline.zcard(key);
    pipeline.zadd(key, now.toString(), `${now}:${Math.random()}`);
    pipeline.expire(key, this.windowSeconds);

    const results = await pipeline.exec();
    const currentCount = (results?.[1]?.[1] as number) || 0;

    if (currentCount >= this.maxRequests) {
      const oldest = await this.store.zrange(key, 0, 0, true);
      const resetInSeconds = oldest.length >= 2
        ? Math.max(0, this.windowSeconds - (now - parseInt(oldest[1])))
        : this.windowSeconds;

      return { allowed: false, remaining: 0, resetInSeconds };
    }

    return {
      allowed: true,
      remaining: this.maxRequests - currentCount - 1,
      resetInSeconds: this.windowSeconds,
    };
  }
}
