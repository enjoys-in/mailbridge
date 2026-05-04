import type winston from 'winston';
import type { IMiddleware, UserContext, CommandResult } from '@/types';

export class AuthGuard implements IMiddleware {
  constructor(
    private readonly whitelist: string[],
    private readonly logger: winston.Logger,
  ) {}

  async execute(ctx: UserContext): Promise<CommandResult | null> {
    if (this.whitelist.length === 0) return null;

    const allowed =
      this.whitelist.includes(ctx.userId) ||
      this.whitelist.includes(`${ctx.platform}:${ctx.userId}`);

    if (!allowed) {
      this.logger.warn('Unauthorized access attempt', { userId: ctx.userId, platform: ctx.platform });
      return { success: false, message: '🚫 You are not authorized to use this bot.' };
    }

    return null;
  }
}
