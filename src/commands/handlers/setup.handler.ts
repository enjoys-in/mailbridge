import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import type { ConfigStore } from '@/services/config-store';
import type { ProviderStore } from '@/services/provider-store';
import type { SubscriptionService } from '@/services/subscription';
import {
    type ProviderConfig,
    ALL_PROVIDERS, isProviderType, validateProviderConfig,
} from '@/services/providers/types';

/**
 * INI-style single-command setup:
 *
 *   /setup
 *   From: user@domain.com
 *   Provider: unosend
 *   Api-Key: xxxx
 *
 * For custom SMTP:
 *   /setup
 *   From: user@domain.com
 *   Provider: custom
 *   Host: smtp.example.com
 *   Port: 587
 *   Username: user
 *   Password: pass
 *   DefaultFrom: user@example.com
 *   Secure: TLS
 */
export class SetupHandler implements ICommandHandler {
    readonly command = 'setup';

    constructor(
        private readonly configStore: ConfigStore,
        private readonly providerStore: ProviderStore,
        private readonly subscription: SubscriptionService,
    ) { }

    async handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
        const raw = args._raw || '';

        // No body → show template
        if (!raw.trim()) return this.showTemplate(ctx);

        const parsed = this.parseIni(raw);
        if (!parsed.provider && !parsed.from) {
            return { success: false, message: '❌ Could not parse setup. Use the template from `/setup`.' };
        }

        const results: string[] = [];

// Set general config (from, subject, replyTo, cc, bcc)
    const cfgPairs: Record<string, string> = {};
    if (parsed.from) cfgPairs.from = parsed.from;
    if (parsed.subject) cfgPairs.subject = parsed.subject;
    if (parsed.replyto) cfgPairs.replyTo = parsed.replyto;
    if (parsed.cc) cfgPairs.cc = parsed.cc;
    if (parsed.bcc) cfgPairs.bcc = parsed.bcc;

        if (Object.keys(cfgPairs).length > 0) {
            await this.configStore.setMultiple(ctx, cfgPairs);
            results.push(...Object.entries(cfgPairs).map(([k, v]) => `✅ \`${k}\` → \`${v}\``));
        }

        // Set provider config
        if (parsed.provider) {
            if (!isProviderType(parsed.provider)) {
                return {
                    success: false,
                    message: `❌ Unknown provider: \`${parsed.provider}\`\nAvailable: ${ALL_PROVIDERS.map((p) => `\`${p}\``).join(', ')}`,
                };
            }

            if (parsed.provider === 'custom') {
                const subscribed = await this.subscription.isSubscribed(ctx.platform, ctx.userId);
                if (!subscribed) {
                    return { success: false, message: '❌ Custom SMTP requires a subscription. Contact admin.' };
                }
            }

            const provCfg: ProviderConfig = { provider: parsed.provider };
            if (parsed.apikey) provCfg.apiKey = parsed.apikey;
            if (parsed.host) provCfg.host = parsed.host;
            if (parsed.port) provCfg.port = parseInt(parsed.port, 10);
            if (parsed.username) provCfg.username = parsed.username;
            if (parsed.password) provCfg.password = parsed.password;
            if (parsed.secure) provCfg.secure = this.parseSecure(parsed.secure);
            if (parsed.defaultfrom) provCfg.defaultFrom = parsed.defaultfrom;

            const configName = parsed.name || undefined;
            const errors = validateProviderConfig(provCfg);
            const savedName = await this.providerStore.set(ctx.platform, ctx.userId, provCfg, configName);

            if (errors.length > 0) {
                results.push(`⚠️ Provider \`${provCfg.provider}\` saved as \`${savedName}\` (incomplete: ${errors.join(', ')})`);
            } else {
                results.push(`✅ Provider \`${provCfg.provider}\` configured as \`${savedName}\``);
            }
        }

        return { success: true, message: `📨 *Setup Complete:*\n${results.join('\n')}` };
    }

    private showTemplate(ctx: UserContext): CommandResult {
        const sub = ctx.platform === 'slack' ? '!' : '/';
        return {
            success: true,
            message: [
                '📋 *Quick Setup Template*',
                '',
                'Copy, fill, and send:',
                '',
                '```',
                `${sub}setup`,
                'From: Venkat <you@domain.com>',
                'Provider: unosend/resend',
                'Api-Key: your-api-key',
                'Name: work',
                'CC: boss@domain.com',
                'BCC: archive@domain.com',
                '```',
                '',
                '*For custom SMTP:*',
                '```',
                `${sub}setup`,
                'From: you@domain.com',
                'Provider: custom',
                'Name: office-smtp',
                'Host: smtp.example.com',
                'Port: 587',
                'Username: your-username',
                'Password: your-password',
                'DefaultFrom: you@domain.com',
                'Secure: TLS',
                '```',
                '',
                `*Providers:* ${ALL_PROVIDERS.map((p) => `\`${p}\``).join(', ')}`,
                '_Custom SMTP requires subscription._',
                '',
                '_Add `Name:` to save multiple configs. Use `/config default=name` to switch, `/send provider=name` to pick per-email._',
            ].join('\n'),
        };
    }

    private parseIni(raw: string): Record<string, string> {
        const result: Record<string, string> = {};
        for (const line of raw.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;

            // Strip section headers like [CustomSMTP]
            if (trimmed.startsWith('[') && trimmed.endsWith(']')) continue;

            const colonIdx = trimmed.indexOf(':');
            if (colonIdx === -1) continue;

            const key = trimmed.slice(0, colonIdx).trim().toLowerCase()
                .replace(/[-_\s]/g, '')
                .replace('sender', 'from')
                .replace('apikey', 'apikey');
            const value = trimmed.slice(colonIdx + 1).trim();
            if (key && value) result[key] = value;
        }
        return result;
    }

    private parseSecure(val: string): 'ssl' | 'tls' | 'false' {
        const lower = val.toLowerCase();
        if (lower === 'ssl' || lower === 'true') return 'ssl';
        if (lower === 'tls' || lower === 'starttls') return 'tls';
        return 'false';
    }
}
