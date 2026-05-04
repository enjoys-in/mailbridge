import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import type { AnalyticsService } from '@/services/analytics';

export class StatsHandler implements ICommandHandler {
  readonly command = 'stats';

  constructor(private readonly analytics: AnalyticsService) {}

  async handle(ctx: UserContext): Promise<CommandResult> {
    const [global, user] = await Promise.all([
      this.analytics.getSnapshot(),
      this.analytics.getUserStats(ctx),
    ]);

    const message = [
      '📊 *Email Statistics*',
      '',
      '*Your Stats:*',
      `• Sent: ${user.sent}`,
      `• Failed: ${user.failed}`,
      '',
      '*Global (Today):*',
      `• Sent: ${global.sentToday}`,
      `• Failed: ${global.failedToday}`,
      '',
      '*Global (All Time):*',
      `• Sent: ${global.totalSent}`,
      `• Failed: ${global.totalFailed}`,
    ].join('\n');

    return { success: true, message };
  }
}
