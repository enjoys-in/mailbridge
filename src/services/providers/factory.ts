import type winston from 'winston';
import type { IEmailProvider } from '@/types';
import type { ProviderConfig } from './types';
import { EmailService } from '@/services/email';
import { SmtpEmailService } from '@/services/smtp';
import { ResendProvider } from './resend';
import { SendGridProvider } from './sendgrid';

/**
 * Creates IEmailProvider instances from user provider configs.
 * Caches SMTP transporters by connection string to avoid reconnecting.
 */
export class ProviderFactory {
  private readonly smtpCache = new Map<string, SmtpEmailService>();

  constructor(
    private readonly logger: winston.Logger,
    private readonly fallbackApiKey: string,
    private readonly fallbackApiUrl: string,
  ) {}

  create(config: ProviderConfig): IEmailProvider {
    switch (config.provider) {
      case 'unosend':
        return new EmailService(
          config.apiKey || this.fallbackApiKey,
          this.logger,
          this.fallbackApiUrl,
        );

      case 'resend':
        return new ResendProvider(config.apiKey!, this.logger);

      case 'sendgrid':
        return new SendGridProvider(config.apiKey!, this.logger);

      case 'custom':
        return this.getOrCreateSmtp(config);
    }
  }

  /** Default provider using the app-level Unosend API key */
  createDefault(): IEmailProvider {
    return new EmailService(this.fallbackApiKey, this.logger, this.fallbackApiUrl);
  }

  private getOrCreateSmtp(config: ProviderConfig): SmtpEmailService {
    const cacheKey = `${config.host}:${config.port}:${config.username}`;
    const cached = this.smtpCache.get(cacheKey);
    if (cached) return cached;

    const secure = config.secure === 'ssl' || (config.secure === 'tls' && config.port === 465);
    const provider = new SmtpEmailService(
      this.logger,
      config.host!,
      config.port || 587,
      secure,
      config.username || '',
      config.password || '',
    );

    this.smtpCache.set(cacheKey, provider);
    return provider;
  }

  clearCache(): void {
    this.smtpCache.clear();
  }
}
