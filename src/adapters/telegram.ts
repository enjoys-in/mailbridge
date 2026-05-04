import TelegramBot from 'node-telegram-bot-api';
import type winston from 'winston';
import { BaseBotAdapter } from './base';
import type { UserContext } from '@/types';

export class TelegramAdapter extends BaseBotAdapter {
  readonly platform = 'telegram' as const;
  private bot: TelegramBot | null = null;

  constructor(
    private readonly token: string,
    logger: winston.Logger,
  ) {
    super(logger);
  }

  async start(): Promise<void> {
    if (!this.token) throw new Error('TELEGRAM_BOT_TOKEN not set');

    this.bot = new TelegramBot(this.token, {
      polling: { params: { allowed_updates: ['message'] } },
    });

    // Drop pending updates to avoid 409 conflict with stale sessions
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- no types for deleteWebHook options
    try { await (this.bot as any).deleteWebHook({ drop_pending_updates: true }); } catch (_e) { /* ignore */ }

    await this.bot.setMyCommands([
      { command: 'start', description: 'Welcome & quick start guide' },
      { command: 'send', description: 'Send email — /send to=email subject=... body=...' },
      { command: 'compose', description: 'Compose email step-by-step (interactive wizard)' },
      { command: 'config', description: 'Set defaults — /config from=... subject=... replyTo=...' },
      { command: 'template', description: 'Manage templates — /template save|list|show|delete' },
      { command: 'stats', description: 'View email statistics' },
      { command: 'help', description: 'Show all commands and usage' },
    ]);

    this.bot.on('message', async (msg) => {
      if (!msg.text || !this.handler) return;

      const ctx: UserContext = {
        userId: msg.from?.id.toString() || '',
        platform: 'telegram',
        username: msg.from?.username || msg.from?.first_name,
      };

      // User can reply to any bot message — treat as continuation
      const text = msg.text;

      try {
        const result = await this.handler(ctx, text);
        if (result.message) {
          await this.bot!.sendMessage(msg.chat.id, result.message, { parse_mode: 'Markdown' });
        }
      } catch (err) {
        this.logger.error('Telegram handler error', { error: err, userId: ctx.userId });
        await this.bot!.sendMessage(msg.chat.id, '❌ An error occurred.');
      }
    });

    this.bot.on('polling_error', (err) =>
      this.logger.error('Telegram polling error', { error: err.message }),
    );

    this.logger.info('Telegram adapter started');
  }

  async sendToUser(userId: string, message: string): Promise<void> {
    if (!this.bot) return;
    try {
      await this.bot.sendMessage(userId, message, { parse_mode: 'Markdown' });
    } catch (err) {
      this.logger.error('Telegram sendToUser failed', { userId, error: err });
    }
  }

  async stop(): Promise<void> {
    if (this.bot) {
      await this.bot.stopPolling();
      this.bot = null;
      this.logger.info('Telegram adapter stopped');
    }
  }
}
