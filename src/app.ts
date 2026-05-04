import type winston from 'winston';
import { AppConfig } from '@/config';
import { createLogger } from '@/lib/logger';
import type { UserContext, CommandResult, EmailJob } from '@/types';

import { type IKeyValueStore, createStore } from '@/lib/store';
import { RedisStore } from '@/lib/store/redis-store';
import { createJobQueue, createJobWorker } from '@/lib/queue';

import { ConfigStore } from '@/services/config-store';
import { TemplateStore } from '@/services/template-store';
import { AnalyticsService } from '@/services/analytics';
import { ConversationManager } from '@/services/conversation';
import { DraftReminderService } from '@/services/draft-reminder';
import { RateLimiter } from '@/services/rate-limiter';
import { ProviderStore } from '@/services/provider-store';
import { SubscriptionService } from '@/services/subscription';
import { ProviderFactory } from '@/services/providers/factory';
import { HttpApi } from '@/http/server';
import { InputValidator } from '@/validators';

import { EmailQueue } from '@/queue/email-queue';
import { EmailWorker } from '@/queue/email-worker';

import { MiddlewarePipeline } from '@/middleware/pipeline';
import { AuthGuard } from '@/middleware/auth.guard';
import { RateLimitGuard } from '@/middleware/rate-limit.guard';

import { CommandRouter } from '@/commands/router';
import { HelpHandler } from '@/commands/handlers/help.handler';
import { ConfigHandler } from '@/commands/handlers/config.handler';
import { SendHandler } from '@/commands/handlers/send.handler';
import { TemplateHandler } from '@/commands/handlers/template.handler';
import { StatsHandler } from '@/commands/handlers/stats.handler';
import { ComposeHandler } from '@/commands/handlers/compose.handler';
import { StartHandler } from '@/commands/handlers/start.handler';
import { SetupHandler } from '@/commands/handlers/setup.handler';
import { DraftHandler } from '@/commands/handlers/draft.handler';
import { CancelHandler } from '@/commands/handlers/cancel.handler';

import { type BotAdapter, TelegramAdapter, SlackAdapter, DiscordAdapter, TeamsAdapter } from '@/adapters';

export class Application {
  private readonly config: AppConfig;
  private readonly logger: winston.Logger;
  private readonly adapters: BotAdapter[] = [];

  private store!: IKeyValueStore;
  private pipeline!: MiddlewarePipeline;
  private router!: CommandRouter;
  private emailQueue!: EmailQueue;
  private emailWorker!: EmailWorker;
  private draftReminder!: DraftReminderService;
  private httpApi: HttpApi | null = null;

  constructor() {
    this.config = new AppConfig();
    this.logger = createLogger(this.config);
  }

  async start(): Promise<void> {
    this.logger.info('Starting Unosend...', { env: this.config.nodeEnv });

    // --- Storage Backend ---
    this.store = createStore(this.config.storageBackend, this.logger, {
      redisUrl: this.config.storageBackend === 'redis' ? this.config.redisUrl : undefined,
      rocksdbPath: this.config.rocksdbPath,
    });

    // --- Core Services ---
    const validator = new InputValidator(this.config.maxBodyLength, this.config.maxSubjectLength);
    const configStore = new ConfigStore(this.store, this.logger);
    const templateStore = new TemplateStore(this.store, this.logger);
    const analytics = new AnalyticsService(this.store);
    const conversationManager = new ConversationManager(this.store);
    const providerStore = new ProviderStore(this.store, this.logger);
    const subscription = new SubscriptionService(this.store, this.config.subscriptionEnabled);
    const providerFactory = new ProviderFactory(this.logger, this.config.unosendApiKey, this.config.unosendApiUrl);

    // --- Queue Backend ---
    const redisConn = this.store instanceof RedisStore ? this.store.getRawClient() : undefined;
    const queueOpts = {
      queueName: 'unosend-email',
      redisConnection: redisConn,
      sqlitePath: this.config.sqliteQueuePath,
      removeOnComplete: this.config.queueRemoveOnComplete,
      removeOnFail: this.config.queueRemoveOnFail,
      concurrency: this.config.queueConcurrency,
      limiter: { max: this.config.queueRateMax, duration: this.config.queueRateDurationMs },
    };

    const jobQueue = createJobQueue<EmailJob>(this.config.queueBackend, queueOpts);
    this.emailQueue = new EmailQueue(jobQueue, this.config.queueMaxRetries, this.config.queueRetryDelayMs, this.logger);

    // Worker runs in-process by default. Set WORKER_ENABLED=false to run separately via `bun dist/worker.js`
    if (this.config.workerEnabled) {
      const processor = EmailWorker.createProcessor(providerFactory, analytics, this.logger);
      const jobWorker = createJobWorker<EmailJob>(this.config.queueBackend, processor, queueOpts, jobQueue);
      this.emailWorker = new EmailWorker(jobWorker, providerFactory, analytics, this.logger);
    } else {
      this.logger.info('Worker disabled in this process — run separately: bun dist/worker.js');
    }

    // --- Middleware ---
    const limiter = new RateLimiter(this.store, this.config.rateLimitMaxRequests, this.config.rateLimitWindowSeconds);
    this.pipeline = new MiddlewarePipeline()
      .use(new AuthGuard(this.config.whitelistedUsers, this.logger))
      .use(new RateLimitGuard(limiter, this.logger));

    // --- Command Router ---
    const composeHandler = new ComposeHandler(conversationManager, configStore, validator, this.emailQueue, providerStore);

    this.router = new CommandRouter()
      .register(new StartHandler())
      .register(new HelpHandler())
      .register(new ConfigHandler(configStore, validator, providerStore, subscription))
      .register(new SendHandler(configStore, templateStore, validator, this.emailQueue, providerStore))
      .register(new TemplateHandler(templateStore))
      .register(new StatsHandler(analytics))
      .register(new SetupHandler(configStore, providerStore, subscription))
      .register(composeHandler)
      .register(new DraftHandler(conversationManager))
      .register(new CancelHandler(conversationManager));

    // --- Adapters ---
    await this.startAdapters(conversationManager, composeHandler);

    if (this.adapters.length === 0) {
      this.logger.warn('No adapters enabled — set *_ENABLED=true in .env');
    }

    // --- HTTP API for subscriptions ---
    if (this.config.httpApiEnabled && this.config.httpApiSecret) {
      this.httpApi = new HttpApi(subscription, this.config.httpApiSecret, this.logger);
      this.httpApi.start(this.config.httpApiPort);
    }

    // --- Draft Reminder (cron-like) ---
    this.draftReminder = new DraftReminderService(
      conversationManager, this.logger,
      async (ctx, message) => {
        const adapter = this.adapters.find((a) => a.platform === ctx.platform);
        if (adapter) await adapter.sendToUser(ctx.userId, message);
      },
    );
    this.draftReminder.start();

    await this.printStartupTable(analytics);
  }

  async stop(): Promise<void> {
    this.logger.info('Shutting down Unosend...');
    if (this.draftReminder) this.draftReminder.stop();
    if (this.httpApi) this.httpApi.stop();
    for (const adapter of this.adapters) await adapter.stop();
    if (this.emailWorker) await this.emailWorker.close();
    if (this.emailQueue) await this.emailQueue.close();
    if (this.store) await this.store.close();
    this.logger.info('Unosend stopped');
  }

  private async printStartupTable(analytics: AnalyticsService): Promise<void> {
    const enabledAdapters = this.adapters.map((a) => a.platform);
    const stats = await analytics.getSnapshot();
    const line = '─'.repeat(50);

    const rows: [string, string][] = [
      ['Environment', this.config.nodeEnv],
      ['Email Provider', 'Dynamic (per-user)'],
      ['Subscription Mode', this.config.subscriptionEnabled ? 'ENABLED' : 'DISABLED (all access)'],
      ['Storage Backend', this.config.storageBackend.toUpperCase()],
      ['Queue Backend', this.config.queueBackend.toUpperCase()],
      ['Queue Concurrency', String(this.config.queueConcurrency)],
      ['Worker', this.config.workerEnabled ? 'IN-PROCESS' : 'EXTERNAL (separate process)'],
      ['Rate Limit', `${this.config.rateLimitMaxRequests} req / ${this.config.rateLimitWindowSeconds}s`],
      ['HTTP API', this.httpApi ? `port ${this.config.httpApiPort}` : 'disabled'],
      ['Adapters', enabledAdapters.length > 0 ? enabledAdapters.join(', ') : '(none)'],
    ];

    const statsRows: [string, string][] = [
      ['Emails Sent (Today)', String(stats.sentToday)],
      ['Emails Failed (Today)', String(stats.failedToday)],
      ['Emails Sent (All Time)', String(stats.totalSent)],
      ['Emails Failed (All Time)', String(stats.totalFailed)],
    ];

    const allRows = [...rows, ...statsRows];
    const maxKey = Math.max(...allRows.map(([k]) => k.length));

    console.log('');
    console.log(`┌${line}┐`);
    console.log(`│${'  📨 Unosend MailBridge Started'.padEnd(50)}│`);
    console.log(`├${line}┤`);
    for (const [key, val] of rows) {
      const cell = `  ${key.padEnd(maxKey + 2)}${val}`;
      console.log(`│${cell.padEnd(50)}│`);
    }
    console.log(`├${line}┤`);
    console.log(`│${'  Email Stats'.padEnd(50)}│`);
    console.log(`├${line}┤`);
    for (const [key, val] of statsRows) {
      const cell = `  ${key.padEnd(maxKey + 2)}${val}`;
      console.log(`│${cell.padEnd(50)}│`);
    }
    console.log(`└${line}┘`);
    console.log('');
  }

  private async startAdapters(conversation: ConversationManager, composeHandler: ComposeHandler): Promise<void> {
    const handler = async (ctx: UserContext, text: string): Promise<CommandResult> => {
      const trimmed = text.trim();
      const lower = trimmed.toLowerCase();
      const isCommand = trimmed.startsWith('/') || trimmed.startsWith('!');

      // Active compose session — skip rate limiting for session continuations
      const session = await conversation.getSession(ctx);
      if (session) {
        // /cancel always goes to compose handler to clear session
        if (lower === '/cancel' || lower === '!cancel') {
          return composeHandler.continueSession(ctx, session, text);
        }
        // Plain text continues the session (no rate limit)
        if (!isCommand) {
          return composeHandler.continueSession(ctx, session, text);
        }
      }

      // Rate limit + auth only for commands and non-session messages
      const blocked = await this.pipeline.run(ctx);
      if (blocked) return blocked;

      // Commands go to the router (even mid-session: /cancel, /help, etc.)
      if (isCommand) {
        return this.router.route(ctx, text);
      }

      // Plain text with no active session — ignore silently
      return { success: true, message: '' };
    };

    if (this.config.telegramEnabled) {
      const adapter = new TelegramAdapter(this.config.telegramToken, this.logger);
      adapter.setHandler(handler);
      await adapter.start();
      this.adapters.push(adapter);
    }

    if (this.config.slackEnabled) {
      const adapter = new SlackAdapter(
        this.config.slackBotToken, this.config.slackAppToken,
        this.config.slackSigningSecret, this.logger,
      );
      adapter.setHandler(handler);
      await adapter.start();
      this.adapters.push(adapter);
    }

    if (this.config.discordEnabled) {
      const adapter = new DiscordAdapter(this.config.discordToken, this.logger);
      adapter.setHandler(handler);
      await adapter.start();
      this.adapters.push(adapter);
    }

    if (this.config.teamsEnabled) {
      const adapter = new TeamsAdapter(
        this.config.teamsAppId, this.config.teamsAppPassword,
        this.config.teamsPort, this.logger,
      );
      adapter.setHandler(handler);
      await adapter.start();
      this.adapters.push(adapter);
    }
  }
}
