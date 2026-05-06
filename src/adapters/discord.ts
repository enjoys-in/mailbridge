import {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
  Partials,
  type ChatInputCommandInteraction,
} from 'discord.js';
import type winston from 'winston';
import { BaseBotAdapter } from './base';
import type { UserContext } from '@/types';

const SLASH_COMMANDS = [
  new SlashCommandBuilder()
    .setName('start')
    .setDescription('Welcome & quick start guide'),
  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Show all commands and usage'),
  new SlashCommandBuilder()
    .setName('send')
    .setDescription('Send email — /send to=email subject=... body=...')
    .addStringOption((o) => o.setName('args').setDescription('to=email subject=... body=...').setRequired(false)),
  new SlashCommandBuilder()
    .setName('compose')
    .setDescription('Compose email step-by-step (interactive wizard)'),
  new SlashCommandBuilder()
    .setName('config')
    .setDescription('Set defaults — /config from=... subject=... replyTo=...')
    .addStringOption((o) => o.setName('args').setDescription('from=... subject=... replyTo=...').setRequired(false)),
  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Interactive setup wizard for email provider'),
  new SlashCommandBuilder()
    .setName('template')
    .setDescription('Manage templates — /template save|list|show|delete')
    .addStringOption((o) => o.setName('args').setDescription('save|list|show|delete ...').setRequired(false)),
  new SlashCommandBuilder()
    .setName('stats')
    .setDescription('View email statistics'),
  new SlashCommandBuilder()
    .setName('draft')
    .setDescription('Show current draft in compose session'),
  new SlashCommandBuilder()
    .setName('cancel')
    .setDescription('Cancel current compose session'),
];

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
      partials: [Partials.Channel], // needed for DM support
    });

    // --- Slash command interactions ---
    this.client.on(Events.InteractionCreate, (interaction) => void (async () => {
      if (!interaction.isChatInputCommand() || !this.handler) return;

      const cmd = interaction as ChatInputCommandInteraction;
      const args = cmd.options.getString('args') ?? '';
      const text = `/${cmd.commandName}${args ? ' ' + args : ''}`;

      const ctx: UserContext = {
        userId: cmd.user.id,
        platform: 'discord',
        username: cmd.user.username,
      };

      try {
        await cmd.deferReply({ ephemeral: false });
        const result = await this.handler(ctx, text);
        if (result.message) {
          await cmd.editReply(result.message);
        } else {
          await cmd.editReply('✅ Done.');
        }
      } catch (err) {
        this.logger.error('Discord slash command error', { error: err, command: cmd.commandName, userId: ctx.userId });
        if (cmd.deferred) {
          await cmd.editReply('❌ An error occurred.');
        } else {
          await cmd.reply({ content: '❌ An error occurred.', ephemeral: true });
        }
      }
    })());

    // --- Plain text messages (DMs & channels with prefix) ---
    this.client.on(Events.MessageCreate, (message) => void (async () => {
      if (message.author.bot || !this.handler) return;

      // In guilds, only respond to messages starting with / or !
      // In DMs, respond to everything (allows compose session flow)
      const isDM = !message.guild;
      const isCommand = message.content.startsWith('/') || message.content.startsWith('!');
      if (!isDM && !isCommand) return;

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

    this.client.on(Events.ClientReady, (readyClient) => void (async () => {
      readyClient.user.setActivity('/help for commands', { type: 0 });
      this.logger.info('Discord adapter started', { user: readyClient.user.tag });

      // Register slash commands globally
      try {
        const rest = new REST({ version: '10' }).setToken(this.token);
        await rest.put(
          Routes.applicationCommands(readyClient.user.id),
          { body: SLASH_COMMANDS.map((c) => c.toJSON()) },
        );
        this.logger.info('Discord slash commands registered', { count: SLASH_COMMANDS.length });
      } catch (err) {
        this.logger.error('Failed to register Discord slash commands', { error: err });
      }
    })());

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
