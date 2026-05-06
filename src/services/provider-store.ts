import type winston from 'winston';
import type { IKeyValueStore } from '@/lib/store';
import type { ProviderConfig, ProviderType } from '@/services/providers/types';

const PREFIX = 'unosend:provider:';

/** Multi-config storage: maps config names to provider configs */
interface ProviderConfigMap {
  configs: Record<string, ProviderConfig>;
  defaultName: string;
}

/**
 * Stores per-user email provider configurations.
 * Each user can have multiple named configs with one marked as default.
 * Automatically migrates legacy single-config format.
 */
export class ProviderStore {
  constructor(
    private readonly store: IKeyValueStore,
    private readonly logger: winston.Logger,
  ) {}

  private key(platform: string, userId: string): string {
    return `${PREFIX}${platform}:${userId}`;
  }

  /** Parse stored data, migrating legacy single-config format if needed */
  private migrate(raw: string): ProviderConfigMap {
    const parsed = JSON.parse(raw);
    if (parsed.configs && typeof parsed.configs === 'object') {
      return parsed as ProviderConfigMap;
    }
    // Legacy: single ProviderConfig → wrap into named map
    const legacy = parsed as ProviderConfig;
    const name = legacy.provider || 'default';
    return { configs: { [name]: legacy }, defaultName: name };
  }

  private async load(platform: string, userId: string): Promise<ProviderConfigMap | null> {
    const raw = await this.store.get(this.key(platform, userId));
    if (!raw) return null;
    return this.migrate(raw);
  }

  private async save(platform: string, userId: string, map: ProviderConfigMap): Promise<void> {
    await this.store.set(this.key(platform, userId), JSON.stringify(map));
  }

  /** Get the default provider config (backward-compatible) */
  async get(platform: string, userId: string): Promise<ProviderConfig | null> {
    const map = await this.load(platform, userId);
    if (!map) return null;
    return map.configs[map.defaultName] || Object.values(map.configs)[0] || null;
  }

  /** Get a provider config by name */
  async getByName(platform: string, userId: string, name: string): Promise<ProviderConfig | null> {
    const map = await this.load(platform, userId);
    if (!map) return null;
    return map.configs[name] || null;
  }

  /** Get all provider configs with names and default indicator */
  async getAll(platform: string, userId: string): Promise<ProviderConfigMap | null> {
    return this.load(platform, userId);
  }

  /** Get the name of the default config */
  async getDefaultName(platform: string, userId: string): Promise<string | null> {
    const map = await this.load(platform, userId);
    return map?.defaultName || null;
  }

  /** Save a named provider config. First config becomes the default. */
  async set(platform: string, userId: string, config: ProviderConfig, name?: string): Promise<string> {
    const map = await this.load(platform, userId) || { configs: {}, defaultName: '' };
    const configName = name || config.provider || 'default';
    map.configs[configName] = config;
    if (!map.defaultName || Object.keys(map.configs).length === 1) {
      map.defaultName = configName;
    }
    await this.save(platform, userId, map);
    this.logger.debug('Provider config saved', { userId, name: configName, provider: config.provider });
    return configName;
  }

  /** Set the default provider config by name */
  async setDefault(platform: string, userId: string, name: string): Promise<boolean> {
    const map = await this.load(platform, userId);
    if (!map || !map.configs[name]) return false;
    map.defaultName = name;
    await this.save(platform, userId, map);
    return true;
  }

  /** Remove a named provider config */
  async remove(platform: string, userId: string, name: string): Promise<boolean> {
    const map = await this.load(platform, userId);
    if (!map || !map.configs[name]) return false;
    delete map.configs[name];
    if (map.defaultName === name) {
      map.defaultName = Object.keys(map.configs)[0] || '';
    }
    if (Object.keys(map.configs).length === 0) {
      await this.store.del(this.key(platform, userId));
    } else {
      await this.save(platform, userId, map);
    }
    return true;
  }

  async setField(platform: string, userId: string, field: string, value: string): Promise<void> {
    const map = await this.load(platform, userId) || { configs: { default: { provider: 'unosend' as const } }, defaultName: 'default' };
    const cfg = map.configs[map.defaultName] || { provider: 'unosend' as const };
    const record = cfg as unknown as Record<string, unknown>;
    record[field] = field === 'port' ? parseInt(value, 10) : value;
    map.configs[map.defaultName] = cfg;
    await this.save(platform, userId, map);
  }

  async reset(platform: string, userId: string): Promise<void> {
    await this.store.del(this.key(platform, userId));
    this.logger.info('All provider configs reset', { userId, platform });
  }

  async getProvider(platform: string, userId: string): Promise<ProviderType> {
    const cfg = await this.get(platform, userId);
    return cfg?.provider || 'unosend';
  }

  /** Count how many configs the user has */
  async count(platform: string, userId: string): Promise<number> {
    const map = await this.load(platform, userId);
    return map ? Object.keys(map.configs).length : 0;
  }

  /** List all config names */
  async listNames(platform: string, userId: string): Promise<string[]> {
    const map = await this.load(platform, userId);
    return map ? Object.keys(map.configs) : [];
  }
}
