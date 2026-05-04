import type { ICommandHandler, UserContext, CommandResult } from '@/types';

export class HelpHandler implements ICommandHandler {
  readonly command = 'help';

  handle(ctx: UserContext): CommandResult {
    const p = ctx.platform === 'slack' ? '!' : '/';
    const message = [
      '📨 *Unosend — Commands*',
      `_Use \`${p}\` or \`!\` prefix on any platform_`,
      '',
      '*—— Send Email ——*',
      '',
      `*Key-Value:* \`${p}send to=email subject="..." body="..."\``,
      `*With CC/BCC:* \`${p}send to=email cc=a@b.com bcc=c@d.com body="..."\``,
      `*Positional:*`,
      `\`${p}send email@example.com\``,
      '`Subject line`',
      '`Body content...`',
      `*Shorthand:* \`${p}send t/email s/Subject b/Body c/cc@addr bc/bcc@addr\``,
      `*Template:* \`${p}send to=email template=name\``,
      `*Interactive:* \`${p}compose\` — guided step-by-step`,
      `\`${p}draft\` — View your active draft`,
      `\`${p}cancel\` — Discard active draft`,
      '',
      '_Supports `Name <email>` format for from/to/cc/bcc._',
      '',
      '*—— Setup & Provider ——*',
      '',
      `\`${p}setup\` — Quick setup (INI template)`,
      `\`${p}config providers\` — List available providers`,
      `\`${p}config provider\` — Show your provider config`,
      `\`${p}config provider=unosend apiKey=xxx\` — Set provider`,
      '',
      '*—— Config (saved permanently) ——*',
      '',
      `\`${p}config from=you@domain.com\` — Set sender`,
      `\`${p}config from="Venkat <you@domain.com>"\` — With display name`,
      `\`${p}config subject="Default" replyTo=r@d.com\` — Set defaults`,
      `\`${p}config cc=a@b.com bcc=c@d.com\` — Default CC/BCC`,
      `\`${p}config show\` — View all settings`,
      `\`${p}config reset\` — Reset everything`,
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
