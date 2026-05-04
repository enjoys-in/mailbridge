import {
  CloudAdapter,
  ConfigurationBotFrameworkAuthentication,
  ConfigurationServiceClientCredentialFactory,
  TurnContext,
  ActivityTypes,
} from 'botbuilder';
import type winston from 'winston';
import { BaseBotAdapter } from './base';
import type { UserContext } from '@/types';
import { createServer, type Server } from 'http';

export class TeamsAdapter extends BaseBotAdapter {
  readonly platform = 'teams' as const;
  private adapter!: CloudAdapter;
  private server: Server | null = null;
  private conversationRefs = new Map<string, Partial<import('botbuilder').ConversationReference>>();

  constructor(
    private readonly appId: string,
    private readonly appPassword: string,
    private readonly port: number,
    logger: winston.Logger,
  ) {
    super(logger);
  }

  async start(): Promise<void> {
    if (!this.appId || !this.appPassword) throw new Error('TEAMS_APP_ID / TEAMS_APP_PASSWORD not set');

    const credFactory = new ConfigurationServiceClientCredentialFactory({
      MicrosoftAppId: this.appId,
      MicrosoftAppPassword: this.appPassword,
      MicrosoftAppType: 'SingleTenant',
    });

    const auth = new ConfigurationBotFrameworkAuthentication({}, credFactory);
    this.adapter = new CloudAdapter(auth);

    this.adapter.onTurnError = async (context, error) => {
      this.logger.error('Teams adapter error', { error });
      await context.sendActivity('❌ An error occurred.');
    };

    return new Promise((resolve) => {
      this.server = createServer(async (req, res) => {
        if (req.method === 'POST' && req.url === '/api/messages') {
          await this.adapter.process(req, res, {
            run: async (context: TurnContext) => {
              if (context.activity.type === ActivityTypes.Message) {
                await this.handleMessage(context);
              }
            },
          });
        } else {
          res.writeHead(200);
          res.end('OK');
        }
      });

      this.server.listen(this.port, () => {
        this.logger.info('Teams adapter started', { port: this.port });
        resolve();
      });
    });
  }

  private async handleMessage(context: TurnContext): Promise<void> {
    if (!this.handler) return;

    const userId = context.activity.from?.aadObjectId || context.activity.from?.id || '';
    const text = context.activity.text?.trim() || '';
    if (!text) return;

    // Store conversation reference for proactive messaging
    const ref = TurnContext.getConversationReference(context.activity);
    this.conversationRefs.set(userId, ref);

    const ctx: UserContext = {
      userId,
      platform: 'teams',
      username: context.activity.from?.name,
    };

    try {
      const result = await this.handler(ctx, text);
      if (result.message) await context.sendActivity(result.message);
    } catch (err) {
      this.logger.error('Teams handler error', { error: err, userId });
      await context.sendActivity('❌ An error occurred.');
    }
  }

  async sendToUser(userId: string, message: string): Promise<void> {
    const ref = this.conversationRefs.get(userId);
    if (!ref || !this.adapter) return;
    try {
      await this.adapter.continueConversationAsync(this.appId, ref, async (context) => {
        await context.sendActivity(message);
      });
    } catch (err) {
      this.logger.error('Teams sendToUser failed', { userId, error: err });
    }
  }

  async stop(): Promise<void> {
    if (this.server) {
      return new Promise((resolve) => {
        this.server!.close(() => {
          this.server = null;
          this.logger.info('Teams adapter stopped');
          resolve();
        });
      });
    }
  }
}
