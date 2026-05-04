import type winston from 'winston';
import type { IEmailProvider, SendEmailParams } from '@/types';

interface SendGridResponse {
  errors?: Array<{ message: string }>;
}

export class SendGridProvider implements IEmailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly logger: winston.Logger,
  ) {}

  async send(params: SendEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{
            to: params.to.split(',').map((e) => ({ email: e.trim() })),
            ...(params.cc ? { cc: params.cc.split(',').map((e) => ({ email: e.trim() })) } : {}),
            ...(params.bcc ? { bcc: params.bcc.split(',').map((e) => ({ email: e.trim() })) } : {}),
          }],
          from: { email: params.from },
          reply_to: params.replyTo ? { email: params.replyTo } : undefined,
          subject: params.subject,
          content: [{ type: 'text/plain', value: params.body }],
        }),
      });

      if (res.status === 202) {
        const msgId = res.headers.get('x-message-id') || undefined;
        this.logger.info('Email sent via SendGrid', { messageId: msgId, to: params.to });
        return { success: true, messageId: msgId };
      }

      const json = (await res.json()) as SendGridResponse;
      const errMsg = json.errors?.[0]?.message || `HTTP ${res.status}`;
      this.logger.error('SendGrid send failed', { error: errMsg, to: params.to });
      return { success: false, error: errMsg };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.logger.error('SendGrid error', { error: message, to: params.to });
      return { success: false, error: message };
    }
  }
}
