import type winston from 'winston';
import type { IMiddleware, UserContext, CommandResult } from '@/types';
import type { RateLimiter } from '@/services/rate-limiter';

export class RateLimitGuard implements IMiddleware {
  constructor(
    private readonly limiter: RateLimiter,
    private readonly logger: winston.Logger,
  ) {}

  async execute(ctx: UserContext): Promise<CommandResult | null> {
    const result = await this.limiter.check(ctx);

    if (!result.allowed) {
      this.logger.warn('Rate limit exceeded', { userId: ctx.userId, platform: ctx.platform });
      return {
        success: false,
        message: `⚠️ Rate limit exceeded. Try again in ${result.resetInSeconds}s.`,
      };
    }

    return null;
  }
}
