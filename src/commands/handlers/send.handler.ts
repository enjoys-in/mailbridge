import type { ICommandHandler, UserContext, CommandResult, SendEmailParams } from '@/types';
import type { ConfigStore } from '@/services/config-store';
import type { TemplateStore } from '@/services/template-store';
import type { InputValidator } from '@/validators';
import type { EmailQueue } from '@/queue/email-queue';
import type { ProviderStore } from '@/services/provider-store';
import { parseSendInput } from '@/parser';

export class SendHandler implements ICommandHandler {
  readonly command = 'send';

  constructor(
    private readonly configStore: ConfigStore,
    private readonly templateStore: TemplateStore,
    private readonly validator: InputValidator,
    private readonly queue: EmailQueue,
    private readonly providerStore: ProviderStore,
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

    // Resolve provider config — by name or default
    let provCfg = parsed.provider
      ? await this.providerStore.getByName(ctx.platform, ctx.userId, parsed.provider)
      : await this.providerStore.get(ctx.platform, ctx.userId);

    if (parsed.provider && !provCfg) {
      const names = await this.providerStore.listNames(ctx.platform, ctx.userId);
      return {
        success: false,
        message: `❌ Provider config \`${parsed.provider}\` not found.\n${names.length > 0 ? `Available: ${names.map((n) => `\`${n}\``).join(', ')}` : 'No providers configured. Use `/setup` first.'}`,
      };
    }

    const userCfg = await this.configStore.get(ctx);
    const from = parsed.from || userCfg.from || provCfg?.defaultFrom;
    const subject = parsed.subject || userCfg.subject || '(No Subject)';
    const replyTo = parsed.replyTo || userCfg.replyTo;
    const cc = parsed.cc || userCfg.cc;
    const bcc = parsed.bcc || userCfg.bcc;
    const body = parsed.body || '';

    if (!from) {
      const provider = provCfg?.provider || 'unosend';
      if (provider === 'custom') {
        return { success: false, message: '❌ No sender address. Set `DefaultFrom` in your SMTP config via `/setup`, or use `/config from=you@domain.com`' };
      }
      return { success: false, message: '❌ No sender address. Use `/config from=you@domain.com` or `/setup` to set your sender.' };
    }

    const finalArgs: Record<string, string> = { to: parsed.to, from, subject, body };
    if (cc) finalArgs.cc = cc;
    if (bcc) finalArgs.bcc = bcc;
    const validation = this.validator.validateSendParams(finalArgs);
    if (!validation.valid) {
      return { success: false, message: `❌ Validation failed:\n${validation.errors.map((e) => `• ${e}`).join('\n')}` };
    }

    const params: SendEmailParams = { to: parsed.to, subject, body, from, replyTo, cc, bcc };
    const jobId = await this.queue.enqueue(ctx, params, provCfg || undefined);

    const parts = [
      `✅ Email queued!`,
      `• To: \`${parsed.to}\``,
    ];
    if (cc) parts.push(`• CC: \`${cc}\``);
    if (bcc) parts.push(`• BCC: \`${bcc}\``);
    parts.push(`• Subject: \`${subject}\``);

    // Show provider info when user has multiple configs
    const providerCount = await this.providerStore.count(ctx.platform, ctx.userId);
    const providerLabel = parsed.provider || await this.providerStore.getDefaultName(ctx.platform, ctx.userId) || provCfg?.provider || 'unosend';
    if (providerCount > 1) {
      parts.push(`• Provider: \`${providerLabel}\`${!parsed.provider ? ' _(default)_' : ''}`);
    }

    parts.push(`• Job: \`${jobId.slice(0, 8)}...\``);

    return { success: true, message: parts.join('\n') };
  }

  private usageMessage(): string {
    return [
      '❌ Missing recipient. Try one of these formats:',
      '',
      '*Key-Value:*',
      '`/send to=email subject="Hello" body="Message"`',
      '`/send to=email cc=a@b.com bcc=c@d.com body="Msg"`',
      '',
      '*Positional:*',
      '`/send email@example.com`',
      '`Subject line`',
      '`Body content here...`',
      '',
      '*Shorthand:*',
      '`/send t/email s/Subject b/Body c/cc@addr bc/bcc@addr`',
      '',
      '*Interactive:*',
      '`/compose` — guided step-by-step wizard',
      '',
      '_Supports `Name <email>` format for from/to/cc/bcc._',
    ].join('\n');
  }
}
