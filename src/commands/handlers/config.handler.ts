import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import type { ConfigStore } from '@/services/config-store';
import type { InputValidator } from '@/validators';
import type { ProviderStore } from '@/services/provider-store';
import type { SubscriptionService } from '@/services/subscription';
import {
  type ProviderConfig, type ProviderType,
  ALL_PROVIDERS, PROVIDER_FIELDS, isProviderType, validateProviderConfig,
} from '@/services/providers/types';

export class ConfigHandler implements ICommandHandler {
  readonly command = 'config';

  constructor(
    private readonly store: ConfigStore,
    private readonly validator: InputValidator,
    private readonly providerStore: ProviderStore,
    private readonly subscription: SubscriptionService,
  ) {}

  async handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const sub = args._sub;

    if (sub === 'show') return this.show(ctx);
    if (sub === 'reset') return this.reset(ctx);
    if (sub === 'provider') return this.showProvider(ctx);
    if (sub === 'providers') return this.listProviders(ctx);
    if (sub === 'default') return this.setDefaultProvider(ctx, args);
    if (sub === 'remove') return this.removeProvider(ctx, args);
    return this.update(ctx, args);
  }

  private async show(ctx: UserContext): Promise<CommandResult> {
    const cfg = await this.store.get(ctx);
    const allProviders = await this.providerStore.getAll(ctx.platform, ctx.userId);
    const entries = Object.entries(cfg).filter(([, v]) => v !== undefined);

    const lines: string[] = [];
    if (entries.length > 0) lines.push(...entries.map(([k, v]) => `• \`${k}\` = \`${v}\``));

    lines.push('');

    if (allProviders && Object.keys(allProviders.configs).length > 0) {
      const count = Object.keys(allProviders.configs).length;
      lines.push(`*Provider Configs:* (${count})`);
      for (const [name, provCfg] of Object.entries(allProviders.configs)) {
        const isDefault = name === allProviders.defaultName;
        const badge = isDefault ? ' ⭐ _default_' : '';
        lines.push(`\n\`${name}\` — \`${provCfg.provider}\`${badge}`);
        if (provCfg.apiKey) lines.push(`  • apiKey: \`${provCfg.apiKey.slice(0, 6)}...\``);
        if (provCfg.host) lines.push(`  • host: \`${provCfg.host}\``);
        if (provCfg.port) lines.push(`  • port: \`${provCfg.port}\``);
        if (provCfg.defaultFrom) lines.push(`  • defaultFrom: \`${provCfg.defaultFrom}\``);
      }
      if (count > 1) {
        lines.push('', '_Use `/config default=name` to change default, `/config remove=name` to delete._');
      }
    } else {
      lines.push('*Provider:* `unosend` _(default, no custom config)_');
    }

    return { success: true, message: `📋 *Your Configuration:*\n${lines.join('\n')}` };
  }

  private async showProvider(ctx: UserContext): Promise<CommandResult> {
    const allProviders = await this.providerStore.getAll(ctx.platform, ctx.userId);
    if (!allProviders || Object.keys(allProviders.configs).length === 0) {
      return { success: true, message: '📋 No provider configured. Using default `unosend`.\nSee `/config providers` for options.' };
    }

    const lines: string[] = [];
    for (const [name, cfg] of Object.entries(allProviders.configs)) {
      const isDefault = name === allProviders.defaultName;
      const badge = isDefault ? ' ⭐ _default_' : '';
      lines.push(`*\`${name}\`* — \`${cfg.provider}\`${badge}`);
      if (cfg.apiKey) lines.push(`  • API Key: \`${cfg.apiKey.slice(0, 6)}...\``);
      if (cfg.host) lines.push(`  • Host: \`${cfg.host}\``);
      if (cfg.port) lines.push(`  • Port: \`${cfg.port}\``);
      if (cfg.username) lines.push(`  • Username: \`${cfg.username}\``);
      if (cfg.secure) lines.push(`  • Secure: \`${cfg.secure}\``);
      if (cfg.defaultFrom) lines.push(`  • Default From: \`${cfg.defaultFrom}\``);
      lines.push('');
    }

    return { success: true, message: `📋 *Email Provider Configs:*\n${lines.join('\n')}` };
  }

  private async listProviders(ctx: UserContext): Promise<CommandResult> {
    const lines = ALL_PROVIDERS.map((p) => {
      const f = PROVIDER_FIELDS[p];
      const req = f.required.map((r) => `\`${r}\``).join(', ');
      const opt = f.optional.length > 0 ? ` _(optional: ${f.optional.map((o) => `\`${o}\``).join(', ')})_` : '';
      const label = p === 'custom' ? '🔧 custom (SMTP)' : `📨 ${p}`;
      return `${label}\n  Required: ${req}${opt}`;
    });

    const userNames = await this.providerStore.listNames(ctx.platform, ctx.userId);
    const yourConfigs = userNames.length > 0
      ? `\n\n*Your configs:* ${userNames.map((n) => `\`${n}\``).join(', ')}`
      : '';

    return {
      success: true,
      message: `📋 *Available Providers:*\n\n${lines.join('\n\n')}\n\nUse \`/setup\` to configure (add \`Name:\` for multiple configs).${yourConfigs}`,
    };
  }

  private async setDefaultProvider(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const name = args._raw?.trim();
    if (!name) {
      const names = await this.providerStore.listNames(ctx.platform, ctx.userId);
      return {
        success: false,
        message: `❌ Usage: \`/config default <name>\`\n${names.length > 0 ? `Available: ${names.map((n) => `\`${n}\``).join(', ')}` : 'No provider configs found.'}`,
      };
    }

    const ok = await this.providerStore.setDefault(ctx.platform, ctx.userId, name);
    if (!ok) {
      const names = await this.providerStore.listNames(ctx.platform, ctx.userId);
      return {
        success: false,
        message: `❌ Provider config \`${name}\` not found.\n${names.length > 0 ? `Available: ${names.map((n) => `\`${n}\``).join(', ')}` : 'No provider configs found.'}`,
      };
    }

    return { success: true, message: `✅ Default provider set to \`${name}\`.` };
  }

  private async removeProvider(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const name = args._raw?.trim();
    if (!name) {
      const names = await this.providerStore.listNames(ctx.platform, ctx.userId);
      return {
        success: false,
        message: `❌ Usage: \`/config remove <name>\`\n${names.length > 0 ? `Your configs: ${names.map((n) => `\`${n}\``).join(', ')}` : 'No provider configs found.'}`,
      };
    }

    const ok = await this.providerStore.remove(ctx.platform, ctx.userId, name);
    if (!ok) {
      return { success: false, message: `❌ Provider config \`${name}\` not found.` };
    }

    return { success: true, message: `✅ Provider config \`${name}\` removed.` };
  }

  private async reset(ctx: UserContext): Promise<CommandResult> {
    await this.store.reset(ctx);
    await this.providerStore.reset(ctx.platform, ctx.userId);
    return { success: true, message: '✅ All configuration reset to defaults.' };
  }

  private async update(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const pairs = { ...args };
    delete pairs._sub;
    delete pairs._raw;

    if (Object.keys(pairs).length === 0) {
      return {
        success: false,
        message: '❌ Usage: `/config key=value`\nKeys: `from`, `subject`, `replyTo`, `cc`, `bcc`, `provider`, `apiKey`\nSMTP: `host`, `port`, `username`, `password`, `secure`, `defaultFrom`\nOr: `/config show` | `/config reset` | `/config providers`',
      };
    }

    // Handle provider-related keys
    const providerKeys = ['provider', 'apikey', 'host', 'port', 'username', 'password', 'secure', 'defaultfrom'];
    const provPairs: Record<string, string> = {};
    const cfgPairs: Record<string, string> = {};
    const invalid: string[] = [];

    for (const [key, value] of Object.entries(pairs)) {
      const lower = key.toLowerCase();
      if (providerKeys.includes(lower)) {
        provPairs[lower] = value;
      } else if (this.validator.isValidConfigKey(key)) {
        cfgPairs[key === 'replyto' ? 'replyTo' : key] = value;
      } else {
        invalid.push(key);
      }
    }

    if (invalid.length > 0) {
      return {
        success: false,
        message: `❌ Invalid key(s): ${invalid.map((k) => `\`${k}\``).join(', ')}`,
      };
    }

    const results: string[] = [];

    // Update general config
    if (Object.keys(cfgPairs).length > 0) {
      await this.store.setMultiple(ctx, cfgPairs);
      results.push(...Object.entries(cfgPairs).map(([k, v]) => `• \`${k}\` → \`${v}\``));
    }

    // Update provider config
    if (Object.keys(provPairs).length > 0) {
      const provResult = await this.updateProvider(ctx, provPairs);
      if (!provResult.success) return provResult;
      results.push(provResult.message);
    }

    return { success: true, message: `✅ Updated:\n${results.join('\n')}` };
  }

  private async updateProvider(ctx: UserContext, pairs: Record<string, string>): Promise<CommandResult> {
    const existing = await this.providerStore.get(ctx.platform, ctx.userId) || { provider: 'unosend' as ProviderType };
    const defaultName = await this.providerStore.getDefaultName(ctx.platform, ctx.userId);

    if (pairs.provider) {
      if (!isProviderType(pairs.provider)) {
        return { success: false, message: `❌ Unknown provider: \`${pairs.provider}\`\nAvailable: ${ALL_PROVIDERS.map((p) => `\`${p}\``).join(', ')}` };
      }

      // Check subscription for custom SMTP
      if (pairs.provider === 'custom') {
        const subscribed = await this.subscription.isSubscribed(ctx.platform, ctx.userId);
        if (!subscribed) {
          return { success: false, message: '❌ Custom SMTP requires a subscription. Contact admin to upgrade.' };
        }
      }
      existing.provider = pairs.provider;
    }

    const fieldMap: Record<string, keyof ProviderConfig> = {
      apikey: 'apiKey', host: 'host', port: 'port',
      username: 'username', password: 'password', secure: 'secure', defaultfrom: 'defaultFrom',
    };

    for (const [key, value] of Object.entries(pairs)) {
      if (key === 'provider') continue;
      const mapped = fieldMap[key];
      if (mapped) {
        const record = existing as unknown as Record<string, unknown>;
        record[mapped] = mapped === 'port' ? parseInt(value, 10) : value;
      }
    }

    const errors = validateProviderConfig(existing);
    if (errors.length > 0) {
      // Still save partial config, just warn
      await this.providerStore.set(ctx.platform, ctx.userId, existing, defaultName || undefined);
      return { success: true, message: `• Provider: \`${existing.provider}\` _(incomplete: ${errors.join(', ')})_` };
    }

    await this.providerStore.set(ctx.platform, ctx.userId, existing, defaultName || undefined);
    return { success: true, message: `• Provider: \`${existing.provider}\` ✅` };
  }
}
