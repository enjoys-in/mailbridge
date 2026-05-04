import type { IKeyValueStore } from '@/lib/store';
import type { AnalyticsSnapshot, UserContext } from '@/types';

const PREFIX = 'unosend:analytics:';

export class AnalyticsService {
  private readonly globalKey = `${PREFIX}global`;

  constructor(private readonly store: IKeyValueStore) {}

  private userKey(ctx: UserContext): string {
    return `${PREFIX}user:${ctx.platform}:${ctx.userId}`;
  }

  async recordSent(ctx: UserContext): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    const pipe = this.store.pipeline();
    pipe.hincrby(this.globalKey, 'total_sent', 1);
    pipe.hincrby(this.globalKey, `sent:${today}`, 1);
    pipe.hincrby(this.userKey(ctx), 'total_sent', 1);
    await pipe.exec();
  }

  async recordFailed(ctx: UserContext): Promise<void> {
    const today = new Date().toISOString().split('T')[0];
    const pipe = this.store.pipeline();
    pipe.hincrby(this.globalKey, 'total_failed', 1);
    pipe.hincrby(this.globalKey, `failed:${today}`, 1);
    pipe.hincrby(this.userKey(ctx), 'total_failed', 1);
    await pipe.exec();
  }

  async getSnapshot(): Promise<AnalyticsSnapshot> {
    const today = new Date().toISOString().split('T')[0];
    const data = await this.store.hgetall(this.globalKey);
    return {
      totalSent: parseInt(data['total_sent'] || '0', 10),
      totalFailed: parseInt(data['total_failed'] || '0', 10),
      sentToday: parseInt(data[`sent:${today}`] || '0', 10),
      failedToday: parseInt(data[`failed:${today}`] || '0', 10),
    };
  }

  async getUserStats(ctx: UserContext): Promise<{ sent: number; failed: number }> {
    const data = await this.store.hgetall(this.userKey(ctx));
    return {
      sent: parseInt(data['total_sent'] || '0', 10),
      failed: parseInt(data['total_failed'] || '0', 10),
    };
  }
}
