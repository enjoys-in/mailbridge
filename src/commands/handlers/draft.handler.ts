import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import type { ConversationManager } from '@/services/conversation';

export class DraftHandler implements ICommandHandler {
  readonly command = 'draft';

  constructor(private readonly conversation: ConversationManager) {}

  async handle(ctx: UserContext): Promise<CommandResult> {
    const session = await this.conversation.getSession(ctx);

    if (!session) {
      return { success: true, message: '📋 No active draft. Use /compose to start one.' };
    }

    const ttl = await this.conversation.getTtl(ctx);
    const mins = Math.ceil(ttl / 60);
    const stepLabel =
      session.step === 'to' ? 'recipient' :
      session.step === 'cc' ? 'CC/BCC' :
      session.step === 'subject' ? 'subject' :
      session.step === 'body' ? 'body' : 'confirm';

    const lines = [
      '📨 *Active Draft*',
      '',
      `• Draft ID: \`${session.id}\``,
      `• To: \`${session.to || '(not set)'}\``,
    ];
    if (session.cc) lines.push(`• CC: \`${session.cc}\``);
    if (session.bcc) lines.push(`• BCC: \`${session.bcc}\``);
    if (session.subject) lines.push(`• Subject: \`${session.subject}\``);
    if (session.bodyLines.length > 0) lines.push(`• Body: ${session.bodyLines.length} line(s)`);
    lines.push(
      `• Step: *${stepLabel}*`,
      `• Expires in ~${mins}min`,
      '',
      'Just reply to continue where you left off.',
      '/cancel — Discard this draft',
    );

    return { success: true, message: lines.join('\n') };
  }
}
