import type winston from 'winston';
import type { IKeyValueStore } from '@/lib/store';
import type { UserConfig, UserContext } from '@/types';

const PREFIX = 'unosend:config:';

export class ConfigStore {
  constructor(
    private readonly store: IKeyValueStore,
    private readonly logger: winston.Logger,
  ) {}

  private key(ctx: UserContext): string {
    return `${PREFIX}${ctx.platform}:${ctx.userId}`;
  }

  async get(ctx: UserContext): Promise<UserConfig> {
    const data = await this.store.hgetall(this.key(ctx));
    return {
      from: data.from || undefined,
      subject: data.subject || undefined,
      replyTo: data.replyTo || undefined,
      cc: data.cc || undefined,
      bcc: data.bcc || undefined,
    };
  }

  async set(ctx: UserContext, key: string, value: string): Promise<void> {
    await this.store.hset(this.key(ctx), key, value);
    this.logger.debug('Config updated', { user: ctx.userId, key });
  }

  async setMultiple(ctx: UserContext, pairs: Record<string, string>): Promise<void> {
    await this.store.hmset(this.key(ctx), pairs);
    this.logger.debug('Config bulk updated', { user: ctx.userId, keys: Object.keys(pairs) });
  }

  async reset(ctx: UserContext): Promise<void> {
    await this.store.del(this.key(ctx));
    this.logger.info('Config reset', { user: ctx.userId, platform: ctx.platform });
  }
}
