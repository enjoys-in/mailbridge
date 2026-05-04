import { App } from '@slack/bolt';
import type winston from 'winston';
import { BaseBotAdapter } from './base';
import type { UserContext } from '@/types';

export class SlackAdapter extends BaseBotAdapter {
  readonly platform = 'slack' as const;
  private app: App | null = null;

  constructor(
    private readonly botToken: string,
    private readonly appToken: string,
    private readonly signingSecret: string,
    logger: winston.Logger,
  ) {
    super(logger);
  }

  /** Strip Slack-specific markup so handlers receive clean text */
  private sanitize(text: string): string {
    return text
      // <mailto:email|email> → <email> (preserve angle brackets for Name <email> format)
      .replace(/<mailto:([^|>]+)(?:\|[^>]+)?>/g, '<$1>')
      // <http://url|label> → label (or url if no label)
      .replace(/<(https?:\/\/[^|>]+)\|([^>]+)>/g, '$2')
      .replace(/<(https?:\/\/[^>]+)>/g, '$1')
      // <@U123> → @user (keep as-is, rarely relevant)
      // <#C123|channel> → #channel
      .replace(/<#[^|>]+\|([^>]+)>/g, '#$1');
  }

  async start(): Promise<void> {
    if (!this.botToken || !this.appToken) throw new Error('Slack tokens not set');

    this.app = new App({
      token: this.botToken,
      appToken: this.appToken,
      signingSecret: this.signingSecret,
      socketMode: true,
    });

    this.app.message(async ({ message, say }) => {
      if (message.subtype || !('text' in message)) return;
      const text = this.sanitize(message.text || '');
      if (!this.handler) return;

      const ctx: UserContext = { userId: message.user || '', platform: 'slack' };

      try {
        const result = await this.handler(ctx, text);
        if (result.message) await say(result.message);
      } catch (err) {
        this.logger.error('Slack handler error', { error: err, userId: ctx.userId });
        await say('❌ An error occurred.');
      }
    });

    // Handle slash commands
    const commands = ['start', 'send', 'compose', 'draft', 'cancel', 'setup', 'config', 'template', 'stats', 'help'];
    for (const cmd of commands) {
      this.app.command(`/${cmd}`, async ({ command, ack }) => {
        await ack();
        if (!this.handler) return;

        const text = `/${cmd}${command.text ? ' ' + this.sanitize(command.text) : ''}`;
        const ctx: UserContext = { userId: command.user_id, platform: 'slack' };

        try {
          const result = await this.handler(ctx, text);
          if (result.message) {
            await this.app!.client.chat.postMessage({
              channel: command.user_id,
              text: result.message,
            });
          }
        } catch (err) {
          this.logger.error('Slack command error', { error: err, command: cmd, userId: ctx.userId });
          await this.app!.client.chat.postMessage({
            channel: command.user_id,
            text: '❌ An error occurred.',
          });
        }
      });
    }

    this.app.event('app_mention', async ({ event, say }) => {
      if (!this.handler) return;
      const text = this.sanitize(event.text.replace(/<@[^>]+>\s*/, '').trim());
      if (!text.startsWith('/') && !text.startsWith('!')) return;

      const ctx: UserContext = { userId: event.user || '', platform: 'slack' };

      try {
        const result = await this.handler(ctx, text);
        if (result.message) await say(result.message);
      } catch (err) {
        this.logger.error('Slack mention error', { error: err, userId: ctx.userId });
        await say('❌ An error occurred.');
      }
    });

    await this.app.start();
    this.logger.info('Slack adapter started (socket mode)');
  }

  async sendToUser(userId: string, message: string): Promise<void> {
    if (!this.app) return;
    try {
      await this.app.client.chat.postMessage({ channel: userId, text: message });
    } catch (err) {
      this.logger.error('Slack sendToUser failed', { userId, error: err });
    }
  }

  async stop(): Promise<void> {
    if (this.app) {
      await this.app.stop();
      this.app = null;
      this.logger.info('Slack adapter stopped');
    }
  }
}
