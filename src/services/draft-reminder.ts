import type winston from 'winston';
import { ConversationManager } from '@/services/conversation';
import type { Platform, UserContext } from '@/types';

export type SendNotification = (ctx: UserContext, message: string) => Promise<void>;

const REMIND_AFTER_MS = 5 * 60 * 1000; // 5 minutes idle
const CHECK_INTERVAL_MS = 60 * 1000; // check every minute

export class DraftReminderService {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly conversation: ConversationManager,
    private readonly logger: winston.Logger,
    private readonly notify: SendNotification,
  ) {}

  start(): void {
    this.timer = setInterval(() => void this.check(), CHECK_INTERVAL_MS);
    this.logger.info('Draft reminder service started', { intervalMs: CHECK_INTERVAL_MS });
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.info('Draft reminder service stopped');
    }
  }

  private async check(): Promise<void> {
    try {
      const sessions = await this.conversation.scanActiveSessions();
      const now = Date.now();

      for (const { key, session } of sessions) {
        if (session.reminded) continue;

        const idleMs = now - session.lastActiveAt;
        if (idleMs < REMIND_AFTER_MS) continue;

        // Only remind if there's meaningful progress (at least "to" is set)
        if (!session.to) continue;

        const parsed = ConversationManager.parseKey(key);
        if (!parsed) continue;

        const ctx: UserContext = {
          userId: parsed.userId,
          platform: parsed.platform as Platform,
        };

        const stepLabel = session.step === 'body' ? 'writing the body' :
          session.step === 'subject' ? 'adding a subject' :
          session.step === 'confirm' ? 'confirming' : 'composing';

        const ttl = await this.conversation.getTtl(ctx);
        if (ttl <= 0) continue;
        const minsLeft = Math.ceil(ttl / 60);

        const message = [
          `📨 *You have a pending draft* (\`${session.id}\`)`,
          '',
          `• To: \`${session.to}\``,
          session.subject ? `• Subject: \`${session.subject}\`` : '',
          session.bodyLines.length > 0 ? `• Body: ${session.bodyLines.length} line(s)` : '',
          `• Waiting on: *${stepLabel}*`,
          `• Expires in ~${minsLeft}min`,
          '',
          'Just reply to continue, or `/cancel` to discard.',
        ].filter(Boolean).join('\n');

        try {
          await this.notify(ctx, message);
          await this.conversation.markReminded(ctx);
          this.logger.debug('Draft reminder sent', { userId: ctx.userId, draftId: session.id });
        } catch (err) {
          this.logger.error('Failed to send draft reminder', { userId: ctx.userId, error: err });
        }
      }
    } catch (err) {
      this.logger.error('Draft reminder check failed', { error: err });
    }
  }
}
