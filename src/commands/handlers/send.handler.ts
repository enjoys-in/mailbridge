import type { ICommandHandler, UserContext, CommandResult, SendEmailParams } from '@/types';
import type { ConfigStore } from '@/services/config-store';
import type { TemplateStore } from '@/services/template-store';
import type { InputValidator } from '@/validators';
import type { EmailQueue } from '@/queue/email-queue';
import { parseSendInput } from '@/parser';

export class SendHandler implements ICommandHandler {
  readonly command = 'send';

  constructor(
    private readonly configStore: ConfigStore,
    private readonly templateStore: TemplateStore,
    private readonly validator: InputValidator,
    private readonly queue: EmailQueue,
  ) {}

  async handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const parsed = parseSendInput(args);

    if (parsed.template) {
      const tpl = await this.templateStore.get(ctx, parsed.template);
      if (!tpl) return { success: false, message: `❌ Template \`${parsed.template}\` not found.` };
      if (!parsed.body) parsed.body = tpl.body;
      if (!parsed.subject && tpl.subject) parsed.subject = tpl.subject;
    }

    if (!parsed.to) {
      return { success: false, message: this.usageMessage() };
    }

    const userCfg = await this.configStore.get(ctx);
    const from = parsed.from || userCfg.from;
    const subject = parsed.subject || userCfg.subject || '(No Subject)';
    const replyTo = parsed.replyTo || userCfg.replyTo;
    const body = parsed.body || '';

    if (!from) {
      return { success: false, message: '❌ No sender address. Use `/config from=you@domain.com` or add `from=...`.' };
    }

    const finalArgs: Record<string, string> = { to: parsed.to, from, subject, body };
    const validation = this.validator.validateSendParams(finalArgs);
    if (!validation.valid) {
      return { success: false, message: `❌ Validation failed:\n${validation.errors.map((e) => `• ${e}`).join('\n')}` };
    }

    const params: SendEmailParams = { to: parsed.to, subject, body, from, replyTo };
    const jobId = await this.queue.enqueue(ctx, params);

    return {
      success: true,
      message: `✅ Email queued!\n• To: \`${parsed.to}\`\n• Subject: \`${subject}\`\n• Job: \`${jobId.slice(0, 8)}...\``,
    };
  }

  private usageMessage(): string {
    return [
      '❌ Missing recipient. Try one of these formats:',
      '',
      '*Key-Value:*',
      '`/send to=email subject="Hello" body="Message"`',
      '',
      '*Positional:*',
      '`/send email@example.com`',
      '`Subject line`',
      '`Body content here...`',
      '',
      '*Shorthand:*',
      '`/send t/email s/Subject b/Body text`',
      '',
      '*Interactive:*',
      '`/compose` — guided step-by-step wizard',
    ].join('\n');
  }
}
