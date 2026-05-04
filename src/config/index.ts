import 'dotenv/config';

export class AppConfig {
  private str(key: string, fallback?: string): string {
    const val = process.env[key] ?? fallback;
    if (val === undefined) throw new Error(`Missing required env: ${key}`);
    return val;
  }

  private int(key: string, fallback?: number): number {
    const raw = process.env[key];
    if (!raw) {
      if (fallback !== undefined) return fallback;
      throw new Error(`Missing required env: ${key}`);
    }
    const n = parseInt(raw, 10);
    if (isNaN(n)) throw new Error(`Invalid integer for env ${key}: ${raw}`);
    return n;
  }

  private bool(key: string, fallback = false): boolean {
    const raw = process.env[key];
    if (!raw) return fallback;
    return raw === 'true' || raw === '1';
  }

  private list(key: string): string[] {
    return (process.env[key] || '').split(',').map((s) => s.trim()).filter(Boolean);
  }

  get nodeEnv() { return this.str('NODE_ENV', 'development'); }
  get logLevel() { return this.str('LOG_LEVEL', 'info'); }
  get isProduction() { return this.nodeEnv === 'production'; }

  get redisUrl() { return this.str('REDIS_URL', ''); }

  get storageBackend() { return this.str('STORAGE_BACKEND', this.redisUrl ? 'redis' : 'rocksdb') as 'redis' | 'rocksdb'; }
  get rocksdbPath() { return this.str('ROCKSDB_PATH', './data/unosend.db'); }

  get queueBackend() { return this.str('QUEUE_BACKEND', this.redisUrl ? 'bullmq' : 'sqlite') as 'bullmq' | 'sqlite'; }
  get sqliteQueuePath() { return this.str('SQLITE_QUEUE_PATH', './data/unosend-queue.db'); }

  get telegramEnabled() { return this.bool('TELEGRAM_ENABLED'); }
  get telegramToken() { return this.str('TELEGRAM_BOT_TOKEN', ''); }

  get slackEnabled() { return this.bool('SLACK_ENABLED'); }
  get slackBotToken() { return this.str('SLACK_BOT_TOKEN', ''); }
  get slackAppToken() { return this.str('SLACK_APP_TOKEN', ''); }
  get slackSigningSecret() { return this.str('SLACK_SIGNING_SECRET', ''); }

  get discordEnabled() { return this.bool('DISCORD_ENABLED'); }
  get discordToken() { return this.str('DISCORD_BOT_TOKEN', ''); }

  get teamsEnabled() { return this.bool('TEAMS_ENABLED'); }
  get teamsAppId() { return this.str('TEAMS_APP_ID', ''); }
  get teamsAppPassword() { return this.str('TEAMS_APP_PASSWORD', ''); }
  get teamsPort() { return this.int('TEAMS_PORT', 3978); }

  get whitelistedUsers() { return this.list('WHITELISTED_USERS'); }

  get rateLimitMaxRequests() { return this.int('RATE_LIMIT_MAX_REQUESTS', 10); }
  get rateLimitWindowSeconds() { return this.int('RATE_LIMIT_WINDOW_SECONDS', 60); }

  get queueMaxRetries() { return this.int('QUEUE_MAX_RETRIES', 3); }
  get queueRetryDelayMs() { return this.int('QUEUE_RETRY_DELAY_MS', 5000); }
  get queueConcurrency() { return this.int('QUEUE_CONCURRENCY', 5); }
  get queueRateMax() { return this.int('QUEUE_RATE_MAX', 20); }
  get queueRateDurationMs() { return this.int('QUEUE_RATE_DURATION_MS', 1000); }
  get queueRemoveOnComplete() { return this.int('QUEUE_REMOVE_ON_COMPLETE', 1000); }
  get queueRemoveOnFail() { return this.int('QUEUE_REMOVE_ON_FAIL', 5000); }

  get maxBodyLength() { return this.int('MAX_BODY_LENGTH', 50000); }
  get maxSubjectLength() { return this.int('MAX_SUBJECT_LENGTH', 998); }

  /** When false, all users can use any provider including custom SMTP */
  get subscriptionEnabled() { return this.bool('SUBSCRIPTION_ENABLED'); }

  /** Unosend API key — used as the default/fallback provider */
  get unosendApiKey() { return this.str('UNOSEND_API_KEY', ''); }
  get unosendApiUrl() { return this.str('UNOSEND_API_URL', 'https://api.unosend.co'); }

  /** HTTP API for subscription management */
  get httpApiEnabled() { return this.bool('HTTP_API_ENABLED'); }
  get httpApiPort() { return this.int('HTTP_API_PORT', 3100); }
  get httpApiSecret() { return this.str('HTTP_API_SECRET', ''); }

  /** When true, run the email worker in the same process as the bot (default: true for single-process mode) */
  get workerEnabled() { return this.bool('WORKER_ENABLED', true); }
}
