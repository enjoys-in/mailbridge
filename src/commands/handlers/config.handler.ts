import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import type { ConfigStore } from '@/services/config-store';
import type { InputValidator } from '@/validators';

export class ConfigHandler implements ICommandHandler {
  readonly command = 'config';

  constructor(
    private readonly store: ConfigStore,
    private readonly validator: InputValidator,
  ) {}

  async handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const sub = args._sub;

    if (sub === 'show') return this.show(ctx);
    if (sub === 'reset') return this.reset(ctx);
    return this.update(ctx, args);
  }

  private async show(ctx: UserContext): Promise<CommandResult> {
    const cfg = await this.store.get(ctx);
    const entries = Object.entries(cfg).filter(([, v]) => v !== undefined);

    if (entries.length === 0) {
      return { success: true, message: '📋 No configuration set. Use `/config key=value` to set defaults.' };
    }

    const lines = entries.map(([k, v]) => `• \`${k}\` = \`${v}\``);
    return { success: true, message: `📋 *Your Configuration:*\n${lines.join('\n')}` };
  }

  private async reset(ctx: UserContext): Promise<CommandResult> {
    await this.store.reset(ctx);
    return { success: true, message: '✅ Configuration reset to defaults.' };
  }

  private async update(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const pairs = { ...args };
    delete pairs._sub;

    if (Object.keys(pairs).length === 0) {
      return {
        success: false,
        message: '❌ Usage: `/config key=value`\nKeys: `from`, `subject`, `replyTo`\nOr: `/config show` | `/config reset`',
      };
    }

    const invalid: string[] = [];
    const valid: Record<string, string> = {};

    for (const [key, value] of Object.entries(pairs)) {
      if (this.validator.isValidConfigKey(key)) {
        valid[key === 'replyto' ? 'replyTo' : key] = value;
      } else {
        invalid.push(key);
      }
    }

    if (invalid.length > 0) {
      return {
        success: false,
        message: `❌ Invalid key(s): ${invalid.map((k) => `\`${k}\``).join(', ')}\nAllowed: \`from\`, \`subject\`, \`replyTo\``,
      };
    }

    await this.store.setMultiple(ctx, valid);
    const summary = Object.entries(valid).map(([k, v]) => `• \`${k}\` → \`${v}\``).join('\n');
    return { success: true, message: `✅ Configuration updated:\n${summary}` };
  }
}
