import { Client, GatewayIntentBits, Events } from 'discord.js';
import type winston from 'winston';
import { BaseBotAdapter } from './base';
import type { UserContext } from '@/types';

export class DiscordAdapter extends BaseBotAdapter {
  readonly platform = 'discord' as const;
  private client: Client | null = null;

  constructor(
    private readonly token: string,
    logger: winston.Logger,
  ) {
    super(logger);
  }

  async start(): Promise<void> {
    if (!this.token) throw new Error('DISCORD_BOT_TOKEN not set');

    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
      ],
    });

    this.client.on(Events.MessageCreate, (message) => void (async () => {
      if (message.author.bot || !this.handler) return;

      const ctx: UserContext = {
        userId: message.author.id,
        platform: 'discord',
        username: message.author.username,
      };

      try {
        const result = await this.handler(ctx, message.content);
        if (result.message) await message.reply(result.message);
      } catch (err) {
        this.logger.error('Discord handler error', { error: err, userId: ctx.userId });
        await message.reply('❌ An error occurred.');
      }
    })());

    this.client.on(Events.ClientReady, () => {
      this.client?.user?.setActivity('/help for commands', { type: 0 });
      this.logger.info('Discord adapter started', { user: this.client?.user?.tag });
    });

    await this.client.login(this.token);
  }

  async sendToUser(userId: string, message: string): Promise<void> {
    if (!this.client) return;
    try {
      const user = await this.client.users.fetch(userId);
      const dm = await user.createDM();
      await dm.send(message);
    } catch (err) {
      this.logger.error('Discord sendToUser failed', { userId, error: err });
    }
  }

  async stop(): Promise<void> {
    if (this.client) {
      await this.client.destroy();
      this.client = null;
      this.logger.info('Discord adapter stopped');
    }
  }
}
