import type { ICommandHandler, UserContext, CommandResult, ComposeSession, SendEmailParams } from '@/types';
import type { ConversationManager } from '@/services/conversation';
import type { ConfigStore } from '@/services/config-store';
import type { InputValidator } from '@/validators';
import type { EmailQueue } from '@/queue/email-queue';

export class ComposeHandler implements ICommandHandler {
  readonly command = 'compose';

  constructor(
    private readonly conversation: ConversationManager,
    private readonly configStore: ConfigStore,
    private readonly validator: InputValidator,
    private readonly queue: EmailQueue,
  ) {}

  async handle(ctx: UserContext): Promise<CommandResult> {
    const userCfg = await this.configStore.get(ctx);
    if (!userCfg.from) {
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
      const stepLabel = existing.step === 'to' ? 'recipient' : existing.step === 'subject' ? 'subject' : existing.step === 'body' ? 'body' : 'confirm';
      return {
        success: true,
        message: [
          '📨 *You have a draft in progress!*',
          '',
          `• To: \`${existing.to}\``,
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

    return {
      success: true,
      message: `📨 *Compose Email — Step 1/3* (draft \`${session.id}\`)\n\nWho do you want to send to?\n_(email address)_\n\nType \`/cancel\` anytime to abort.`,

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
    session.step = 'subject';
    await this.conversation.setSession(ctx, session);

    return {
      success: true,
      message: `📨 *Step 2/3 — Subject*\n\n✅ To: \`${session.to}\`\n\nType the subject line _(or \`.\` to skip)_`,
    };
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

    return {
      success: true,
      message: [
        '� *Email Preview*',
        '─────────────────',
        `*To:* \`${session.to}\``,
        `*Subject:* \`${session.subject}\``,
        '─────────────────',
        preview,
        '─────────────────',
        '',
        '`1` ✅ Send now',
        '`2` ✏️ Edit (restart)',
        '`3` ❌ Cancel',
      ].join('\n'),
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
    const from = userCfg.from;

    if (!from) {
      await this.conversation.clearSession(ctx);
      return { success: false, message: '❌ No sender address. Use `/config from=you@domain.com` first.' };
    }

    const body = session.bodyLines.join('\n');
    const params: SendEmailParams = {
      to: session.to!,
      subject: session.subject || '(No Subject)',
      body,
      from,
      replyTo: userCfg.replyTo,
    };

    const jobId = await this.queue.enqueue(ctx, params);
    await this.conversation.clearSession(ctx);

    return {
      success: true,
      message: `✅ Email queued!\n• To: \`${session.to}\`\n• Subject: \`${session.subject}\`\n• Job: \`${jobId.slice(0, 8)}...\``,
    };
  }
}
