import type { ICommandHandler, UserContext, CommandResult } from '@/types';

export class HelpHandler implements ICommandHandler {
  readonly command = 'help';

  async handle(ctx: UserContext): Promise<CommandResult> {
    const p = ctx.platform === 'slack' ? '!' : '/';
    const message = [
      '� *Unosend — Commands*',
      `_Use \`${p}\` or \`!\` prefix on any platform_`,
      '',
      '*—— Send Email ——*',
      '',
      `*Key-Value:* \`${p}send to=email subject="..." body="..."\``,
      `*Positional:*`,
      `\`${p}send email@example.com\``,
      '\`Subject line\`',
      '\`Body content...\`',
      `*Shorthand:* \`${p}send t/email s/Subject b/Body\``,
      `*Template:* \`${p}send to=email template=name\``,
      `*Interactive:* \`${p}compose\` — guided step-by-step`,
      '',
      '*—— Config (saved permanently) ——*',
      '',
      `\`${p}config from=you@domain.com\` — Set sender *(required)*`,
      `\`${p}config subject="Default" replyTo=r@d.com\` — Set defaults`,
      `\`${p}config show\` — View current config`,
      `\`${p}config reset\` — Reset all`,
      '',
      '*—— Templates ——*',
      '',
      `\`${p}template save name=... body=...\``,
      `\`${p}template list\` | \`${p}template show name=...\``,
      `\`${p}template delete name=...\``,
      '',
      `\`${p}stats\` — Email statistics`,
      `\`${p}help\` — This message`,
    ].join('\n');

    return { success: true, message };
  }
}
