import type winston from 'winston';
import type { IKeyValueStore } from '@/lib/store';
import type { Template, UserContext } from '@/types';

const PREFIX = 'unosend:templates:';

export class TemplateStore {
  constructor(
    private readonly store: IKeyValueStore,
    private readonly logger: winston.Logger,
  ) {}

  private key(ctx: UserContext, name: string): string {
    return `${PREFIX}${ctx.platform}:${ctx.userId}:${name}`;
  }

  private pattern(ctx: UserContext): string {
    return `${PREFIX}${ctx.platform}:${ctx.userId}:*`;
  }

  async save(ctx: UserContext, name: string, data: { subject?: string; body: string }): Promise<void> {
    const template: Template = {
      name,
      ...data,
      createdBy: ctx.userId,
      createdAt: Date.now(),
    };
    await this.store.set(this.key(ctx, name), JSON.stringify(template));
    this.logger.info('Template saved', { user: ctx.userId, template: name });
  }

  async get(ctx: UserContext, name: string): Promise<Template | null> {
    const raw = await this.store.get(this.key(ctx, name));
    return raw ? (JSON.parse(raw) as Template) : null;
  }

  async delete(ctx: UserContext, name: string): Promise<boolean> {
    return (await this.store.del(this.key(ctx, name))) > 0;
  }

  async list(ctx: UserContext): Promise<string[]> {
    const keys = await this.store.keys(this.pattern(ctx));
    return keys.map((k) => k.split(':').pop()!);
  }
}
