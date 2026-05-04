import type { IKeyValueStore } from '@/lib/store';

const PREFIX = 'unosend:sub:';

export interface SubscriptionInfo {
  username: string;
  platform: string;
  plan: string;
  activatedAt: number;
}

/**
 * Manages user subscriptions for premium features (e.g. custom SMTP).
 * When SUBSCRIPTION_ENABLED=false (env), all users are treated as subscribed.
 */
export class SubscriptionService {
  constructor(
    private readonly store: IKeyValueStore,
    private readonly enabled: boolean,
  ) {}

  private key(platform: string, userId: string): string {
    return `${PREFIX}${platform}:${userId}`;
  }

  /** Check if a user has an active subscription (or if subscriptions are disabled) */
  async isSubscribed(platform: string, userId: string): Promise<boolean> {
    if (!this.enabled) return true;
    const raw = await this.store.get(this.key(platform, userId));
    return raw !== null;
  }

  async getSubscription(platform: string, userId: string): Promise<SubscriptionInfo | null> {
    const raw = await this.store.get(this.key(platform, userId));
    return raw ? (JSON.parse(raw) as SubscriptionInfo) : null;
  }

  async addSubscription(platform: string, userId: string, username: string, plan = 'pro'): Promise<void> {
    const info: SubscriptionInfo = {
      username,
      platform,
      plan,
      activatedAt: Date.now(),
    };
    await this.store.set(this.key(platform, userId), JSON.stringify(info));
  }

  async removeSubscription(platform: string, userId: string): Promise<boolean> {
    return (await this.store.del(this.key(platform, userId))) > 0;
  }

  /** Add subscription by Telegram username (resolves to telegram:{username}) */
  async addByTelegramUsername(username: string, plan = 'pro'): Promise<void> {
    const clean = username.replace(/^@/, '');
    await this.addSubscription('telegram', clean, clean, plan);
  }

  async removeByTelegramUsername(username: string): Promise<boolean> {
    const clean = username.replace(/^@/, '');
    return this.removeSubscription('telegram', clean);
  }
}
