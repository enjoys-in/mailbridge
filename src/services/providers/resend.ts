import type winston from 'winston';
import type { IEmailProvider, SendEmailParams } from '@/types';

interface ResendResponse {
  id?: string;
  message?: string;
  statusCode?: number;
}

export class ResendProvider implements IEmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly logger: winston.Logger,
  ) {}

  async send(params: SendEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: params.from,
          to: params.to.split(',').map((e) => e.trim()),
          subject: params.subject,
          text: params.body,
          reply_to: params.replyTo || undefined,
          cc: params.cc ? params.cc.split(',').map((e) => e.trim()) : undefined,
          bcc: params.bcc ? params.bcc.split(',').map((e) => e.trim()) : undefined,
        }),
      });

      const json = (await res.json()) as ResendResponse;

      if (!res.ok) {
        const errMsg = json.message || `HTTP ${res.status}`;
        this.logger.error('Resend send failed', { error: errMsg, to: params.to });
        return { success: false, error: errMsg };
      }

      this.logger.info('Email sent via Resend', { messageId: json.id, to: params.to });
      return { success: true, messageId: json.id };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.logger.error('Resend error', { error: message, to: params.to });
      return { success: false, error: message };
    }
  }
}
