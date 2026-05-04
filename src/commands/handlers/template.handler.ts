import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import type { TemplateStore } from '@/services/template-store';

export class TemplateHandler implements ICommandHandler {
  readonly command = 'template';

  constructor(private readonly store: TemplateStore) {}

  async handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    switch (args._sub) {
      case 'list': return this.list(ctx);
      case 'save': return this.save(ctx, args);
      case 'delete': return this.remove(ctx, args);
      case 'show': return this.show(ctx, args);
      default:
        return {
          success: false,
          message: '❌ Usage: `/template [save|list|show|delete]`\n• `save name=... body=...`\n• `list`\n• `show name=...`\n• `delete name=...`',
        };
    }
  }

  private async list(ctx: UserContext): Promise<CommandResult> {
    const names = await this.store.list(ctx);
    if (names.length === 0) return { success: true, message: '📋 No templates. Use `/template save name=... body=...`' };
    return { success: true, message: `📋 *Templates:*\n${names.map((n) => `• \`${n}\``).join('\n')}` };
  }

  private async save(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    if (!args.name) return { success: false, message: '❌ Missing `name`. Usage: `/template save name=... body=...`' };
    if (!args.body) return { success: false, message: '❌ Missing `body`. Usage: `/template save name=... body=...`' };
    await this.store.save(ctx, args.name, { subject: args.subject, body: args.body });
    return { success: true, message: `✅ Template \`${args.name}\` saved.` };
  }

  private async remove(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    if (!args.name) return { success: false, message: '❌ Missing `name`.' };
    const ok = await this.store.delete(ctx, args.name);
    return ok
      ? { success: true, message: `✅ Template \`${args.name}\` deleted.` }
      : { success: false, message: `❌ Template \`${args.name}\` not found.` };
  }

  private async show(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    if (!args.name) return { success: false, message: '❌ Missing `name`.' };
    const tpl = await this.store.get(ctx, args.name);
    if (!tpl) return { success: false, message: `❌ Template \`${args.name}\` not found.` };

    let msg = `📋 *Template: ${tpl.name}*\n`;
    if (tpl.subject) msg += `• Subject: \`${tpl.subject}\`\n`;
    msg += `• Body:\n\`\`\`\n${tpl.body}\n\`\`\``;
    return { success: true, message: msg };
  }
}
