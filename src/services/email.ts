import type winston from 'winston';
import type { IEmailProvider, SendEmailParams } from '@/types';

interface UnosendResponse {
  success: boolean;
  data?: { id: string };
  error?: string;
  message?: string;
}

export class EmailService implements IEmailProvider {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey: string,
    private readonly logger: winston.Logger,
    baseUrl = 'https://api.unosend.co',
  ) {
    this.baseUrl = baseUrl;
  }

  async send(params: SendEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const from = params.from;

    try {
      const res = await fetch(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: params.to.split(',').map((e) => e.trim()),
          subject: params.subject,
          text: params.body,
          reply_to: params.replyTo || undefined,
          cc: params.cc ? params.cc.split(',').map((e) => e.trim()) : undefined,
          bcc: params.bcc ? params.bcc.split(',').map((e) => e.trim()) : undefined,
        }),
      });

      const json = (await res.json()) as UnosendResponse;

      if (!res.ok || !json.success) {
        const errMsg = json.error || json.message || `HTTP ${res.status}`;
        this.logger.error('Email send failed', { error: errMsg, to: params.to });
        return { success: false, error: errMsg };
      }

      this.logger.info('Email sent', { messageId: json.data?.id, to: params.to });
      return { success: true, messageId: json.data?.id };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.logger.error('Email service error', { error: message, to: params.to });
      return { success: false, error: message };
    }
  }
}
