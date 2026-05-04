import type { ICommandHandler, UserContext, CommandResult } from '@/types';

export class StartHandler implements ICommandHandler {
  readonly command = 'start';

  handle(ctx: UserContext): CommandResult {
    const name = ctx.username ? `, ${ctx.username}` : '';
    const message = [
      `📨 *Welcome to Unosend${name}!*`,
      '',
      'Send emails directly from chat — fast, simple, powerful.',
      '',
      '*Quick Start:*',
      '1️⃣ Set your sender: /config from=you@domain.com',
      '2️⃣ Send an email:',
      '   • /send to=user@email.com subject="Hi" body="Hello!"',
      '   • /compose for guided wizard',
      '',
      '*All Commands:*',
      '/send — Send email (4 input formats)',
      '/compose — Step-by-step email wizard',
      '/draft — View active draft',
      '/cancel — Discard active draft',
      '/setup — Quick setup (provider + sender)',
      '/config — Set defaults & provider settings',
      '/template — Save & reuse templates',
      '/stats — View email analytics',
      '/help — Full command reference',
      '',
      '_Type /help for detailed usage._',
    ].join('\n');

    return { success: true, message };
  }
}
