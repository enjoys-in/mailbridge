import type { ICommandHandler, UserContext, CommandResult, ComposeSession, SendEmailParams } from '@/types';
import type { ConversationManager } from '@/services/conversation';
import type { ConfigStore } from '@/services/config-store';
import type { InputValidator } from '@/validators';
import type { EmailQueue } from '@/queue/email-queue';
import type { ProviderStore } from '@/services/provider-store';

export class ComposeHandler implements ICommandHandler {
  readonly command = 'compose';

  constructor(
    private readonly conversation: ConversationManager,
    private readonly configStore: ConfigStore,
    private readonly validator: InputValidator,
    private readonly queue: EmailQueue,
    private readonly providerStore: ProviderStore,
  ) {}

  async handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    const providerName = args.provider;

    // Validate the requested provider exists
    if (providerName) {
      const provCfg = await this.providerStore.getByName(ctx.platform, ctx.userId, providerName);
      if (!provCfg) {
        const names = await this.providerStore.listNames(ctx.platform, ctx.userId);
        return {
          success: false,
          message: `❌ Provider config \`${providerName}\` not found.\n${names.length > 0 ? `Available: ${names.map((n) => `\`${n}\``).join(', ')}` : 'No providers configured. Use `/setup` first.'}`,
        };
      }
    }

    const userCfg = await this.configStore.get(ctx);
    const provCfg = providerName
      ? await this.providerStore.getByName(ctx.platform, ctx.userId, providerName)
      : await this.providerStore.get(ctx.platform, ctx.userId);
    const from = userCfg.from || provCfg?.defaultFrom;

    if (!from) {
      const provider = provCfg?.provider || 'unosend';
      if (provider === 'custom') {
        return { success: false, message: '❌ No sender address. Set `DefaultFrom` in your SMTP config via `/setup`, or use `/config from=you@domain.com`' };
      }
      return {
        success: false,
        message: '❌ Set your sender address first:\n`/config from=you@domain.com`\n\nThen try `/compose` again.',
      };
    }

    // Check for existing session — offer resume
    const existing = await this.conversation.getSession(ctx);
    if (existing && existing.to) {
      const ttl = await this.conversation.getTtl(ctx);
      const mins = Math.ceil(ttl / 60);
      const stepLabel = existing.step === 'to' ? 'recipient' : existing.step === 'cc' ? 'CC/BCC' : existing.step === 'subject' ? 'subject' : existing.step === 'body' ? 'body' : 'confirm';
      return {
        success: true,
        message: [
          '📨 *You have a draft in progress!*',
          '',
          `• To: \`${existing.to}\``,
          existing.cc ? `• CC: \`${existing.cc}\`` : '',
          existing.bcc ? `• BCC: \`${existing.bcc}\`` : '',
          existing.subject ? `• Subject: \`${existing.subject}\`` : '',
          existing.bodyLines.length > 0 ? `• Body: ${existing.bodyLines.length} line(s)` : '',
          `• Step: *${stepLabel}*`,
          `• Expires in ~${mins}min`,
          `• Draft ID: \`${existing.id}\``,
          '',
          'Reply to continue, or:',
          '`new` — Start a fresh email',
          '`/cancel` — Discard this draft',
        ].filter(Boolean).join('\n'),
      };
    }

    const session = await this.conversation.createSession(ctx);
    if (providerName) {
      session.providerName = providerName;
      await this.conversation.setSession(ctx, session);
    }

    // Hint about provider selection when user has multiple configs
    let providerHint = '';
    const providerCount = await this.providerStore.count(ctx.platform, ctx.userId);
    if (providerCount > 1) {
      const label = providerName || await this.providerStore.getDefaultName(ctx.platform, ctx.userId);
      providerHint = `\n_Using provider \`${label}\`${!providerName ? ' (default)' : ''}. Use \`/compose provider=name\` to change._`;
    }

    return {
      success: true,
      message: `📨 *Compose Email — Step 1/3* (draft \`${session.id}\`)\n\nWho do you want to send to?\n_(email address)_\n\nType \`/cancel\` anytime to abort.${providerHint}`,

    };
  }

  async continueSession(ctx: UserContext, session: ComposeSession, input: string): Promise<CommandResult> {
    const lower = input.trim().toLowerCase();

    if (lower === '/cancel' || lower === '!cancel') {
      await this.conversation.clearSession(ctx);
      return { success: true, message: '❌ Compose cancelled.' };
    }

    // "new" restarts the compose flow
    if (lower === 'new') {
      const fresh = await this.conversation.createSession(ctx);
      return {
        success: true,
        message: `📨 *Compose Email — Step 1/3* (draft \`${fresh.id}\`)\n\nWho do you want to send to?\n_(email address)_\n\nType \`/cancel\` anytime to abort.`,
      };
    }

    switch (session.step) {
      case 'to': return this.handleTo(ctx, session, input.trim());
      case 'cc': return this.handleCc(ctx, session, input.trim());
      case 'subject': return this.handleSubject(ctx, session, input.trim());
      case 'body': return this.handleBody(ctx, session, input);
      case 'confirm': return this.handleConfirm(ctx, session, lower);
      default:
        await this.conversation.clearSession(ctx);
        return { success: false, message: '❌ Session expired. Start again with `/compose`.' };
    }
  }

  private async handleTo(ctx: UserContext, session: ComposeSession, input: string): Promise<CommandResult> {
    const emails = input.split(',').map((e) => e.trim()).filter(Boolean);

    for (const email of emails) {
      const v = this.validator.validateEmail(email);
      if (!v.valid) {
        return { success: false, message: `❌ Invalid email \`${email}\`: ${v.error}\n\nTry again or \`/cancel\`.` };
      }
    }

    session.to = emails.join(', ');
    session.step = 'cc';
    await this.conversation.setSession(ctx, session);

    return {
      success: true,
      message: `📨 *CC/BCC (optional)*\n\n✅ To: \`${session.to}\`\n\nAdd CC/BCC recipients or send \`.\` to skip:\n\`cc=a@b.com bcc=c@d.com\`\n_(Supports \`Name <email>\` format)_`,
    };
  }

  private async handleCc(ctx: UserContext, session: ComposeSession, input: string): Promise<CommandResult> {
    if (input !== '.' && input !== 'skip') {
      // Parse cc= and bcc= from input
      const ccMatch = input.match(/cc\s*=\s*([^\s]+(?:\s*,\s*[^\s]+)*)/i);
      const bccMatch = input.match(/bcc\s*=\s*([^\s]+(?:\s*,\s*[^\s]+)*)/i);

      if (ccMatch) {
        const errors = this.validator.validateEmailList(ccMatch[1]);
        if (errors.length > 0) {
          return { success: false, message: `❌ CC error: ${errors.join(', ')}\n\nTry again or \`.\` to skip.` };
        }
        session.cc = ccMatch[1];
      }
      if (bccMatch) {
        const errors = this.validator.validateEmailList(bccMatch[1]);
        if (errors.length > 0) {
          return { success: false, message: `❌ BCC error: ${errors.join(', ')}\n\nTry again or \`.\` to skip.` };
        }
        session.bcc = bccMatch[1];
      }

      // If no cc=/bcc= prefix, treat as cc
      if (!ccMatch && !bccMatch && input.includes('@')) {
        const errors = this.validator.validateEmailList(input);
        if (errors.length > 0) {
          return { success: false, message: `❌ Invalid email: ${errors.join(', ')}\n\nTry again or \`.\` to skip.` };
        }
        session.cc = input;
      }
    }

    session.step = 'subject';
    await this.conversation.setSession(ctx, session);

    const parts = [`📨 *Step 2/3 — Subject*`, '', `✅ To: \`${session.to}\``];
    if (session.cc) parts.push(`✅ CC: \`${session.cc}\``);
    if (session.bcc) parts.push(`✅ BCC: \`${session.bcc}\``);
    parts.push('', 'Type the subject line _(or `.` to skip)_');

    return { success: true, message: parts.join('\n') };
  }

  private async handleSubject(ctx: UserContext, session: ComposeSession, input: string): Promise<CommandResult> {
    session.subject = input === '.' ? '(No Subject)' : input;
    session.step = 'body';
    await this.conversation.setSession(ctx, session);

    return {
      success: true,
      message: [
        '� *Step 3/3 — Body*',
        '',
        `✅ To: \`${session.to}\``,
        `✅ Subject: \`${session.subject}\``,
        '',
        'Type your message below.',
        'Send each part as a message.',
        'When done, send `.` or `done`.',
      ].join('\n'),
    };
  }

  private async handleBody(ctx: UserContext, session: ComposeSession, input: string): Promise<CommandResult> {
    const trimmed = input.trim().toLowerCase();

    if (trimmed === '.' || trimmed === 'done' || trimmed === 'quit') {
      if (session.bodyLines.length === 0) {
        return { success: false, message: '❌ Body is empty. Type your message or `/cancel`.' };
      }
      session.step = 'confirm';
      await this.conversation.setSession(ctx, session);
      return this.showPreview(session);
    }

    session.bodyLines.push(input);
    await this.conversation.setSession(ctx, session);

    const n = session.bodyLines.length;
    return { success: true, message: `✏️ _${n} line${n > 1 ? 's' : ''} added._ Send \`.\` when done.` };
  }

  private showPreview(session: ComposeSession): CommandResult {
    const body = session.bodyLines.join('\n');
    const preview = body.length > 500 ? body.slice(0, 497) + '...' : body;

    const lines = [
      '📋 *Email Preview*',
      '─────────────────',
      `*To:* \`${session.to}\``,
    ];
    if (session.cc) lines.push(`*CC:* \`${session.cc}\``);
    if (session.bcc) lines.push(`*BCC:* \`${session.bcc}\``);
    lines.push(`*Subject:* \`${session.subject}\``);
    if (session.providerName) lines.push(`*Provider:* \`${session.providerName}\``);
    lines.push(
      `*Subject:* \`${session.subject}\``,
      '─────────────────',
      preview,
      '─────────────────',
      '',
      '`1` ✅ Send now',
      '`2` ✏️ Edit (restart)',
      '`3` ❌ Cancel',
    );

    return {
      success: true,
      message: lines.join('\n'),
    };
  }

  private async handleConfirm(ctx: UserContext, session: ComposeSession, input: string): Promise<CommandResult> {
    if (input === '1' || input === 'send') {
      return this.sendEmail(ctx, session);
    }
    if (input === '2' || input === 'edit') {
      const fresh = await this.conversation.createSession(ctx);
      return {
        success: true,
        message: `📨 *Compose Email — Step 1/3* (draft \`${fresh.id}\`)\n\nWho do you want to send to?\n_(email address)_`,
      };
    }
    if (input === '3' || input === 'cancel') {
      await this.conversation.clearSession(ctx);
      return { success: true, message: '❌ Email discarded.' };
    }

    return { success: false, message: 'Reply `1` to send, `2` to edit, or `3` to cancel.' };
  }

  private async sendEmail(ctx: UserContext, session: ComposeSession): Promise<CommandResult> {
    const userCfg = await this.configStore.get(ctx);
    const provCfg = session.providerName
      ? await this.providerStore.getByName(ctx.platform, ctx.userId, session.providerName)
      : await this.providerStore.get(ctx.platform, ctx.userId);
    const from = userCfg.from || provCfg?.defaultFrom;

    if (!from) {
      await this.conversation.clearSession(ctx);
      const provider = provCfg?.provider || 'unosend';
      if (provider === 'custom') {
        return { success: false, message: '❌ No sender address. Set `DefaultFrom` in your SMTP config via `/setup`, or use `/config from=you@domain.com`' };
      }
      return { success: false, message: '❌ No sender address. Use `/config from=you@domain.com` or `/setup` to set your sender.' };
    }

    const body = session.bodyLines.join('\n');
    const params: SendEmailParams = {
      to: session.to!,
      subject: session.subject || '(No Subject)',
      body,
      from,
      replyTo: userCfg.replyTo,
      cc: session.cc || userCfg.cc,
      bcc: session.bcc || userCfg.bcc,
    };

    const jobId = await this.queue.enqueue(ctx, params, provCfg || undefined);
    await this.conversation.clearSession(ctx);

    const parts = [`✅ Email queued!`, `• To: \`${session.to}\``];
    if (params.cc) parts.push(`• CC: \`${params.cc}\``);
    if (params.bcc) parts.push(`• BCC: \`${params.bcc}\``);
    parts.push(`• Subject: \`${session.subject}\``, `• Job: \`${jobId.slice(0, 8)}...\``);

    return { success: true, message: parts.join('\n') };
  }
}
