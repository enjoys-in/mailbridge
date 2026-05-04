import type winston from 'winston';
import type { IKeyValueStore } from '@/lib/store';
import type { ProviderConfig, ProviderType } from '@/services/providers/types';

const PREFIX = 'unosend:provider:';

/**
 * Stores per-user email provider configuration.
 * Each user can configure their preferred provider + credentials.
 */
export class ProviderStore {
  constructor(
    private readonly store: IKeyValueStore,
    private readonly logger: winston.Logger,
  ) {}

  private key(platform: string, userId: string): string {
    return `${PREFIX}${platform}:${userId}`;
  }

  async get(platform: string, userId: string): Promise<ProviderConfig | null> {
    const raw = await this.store.get(this.key(platform, userId));
    if (!raw) return null;
    return JSON.parse(raw) as ProviderConfig;
  }

  async set(platform: string, userId: string, config: ProviderConfig): Promise<void> {
    await this.store.set(this.key(platform, userId), JSON.stringify(config));
    this.logger.debug('Provider config saved', { userId, provider: config.provider });
  }

  async setField(platform: string, userId: string, field: string, value: string): Promise<void> {
    const existing = await this.get(platform, userId) || { provider: 'unosend' as const };
    const record = existing as unknown as Record<string, unknown>;
    record[field] = field === 'port' ? parseInt(value, 10) : value;
    await this.set(platform, userId, existing);
  }

  async reset(platform: string, userId: string): Promise<void> {
    await this.store.del(this.key(platform, userId));
    this.logger.info('Provider config reset', { userId, platform });
  }

  async getProvider(platform: string, userId: string): Promise<ProviderType> {
    const cfg = await this.get(platform, userId);
    return cfg?.provider || 'unosend';
  }
}
