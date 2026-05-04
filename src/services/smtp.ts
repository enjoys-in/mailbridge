import nodemailer from 'nodemailer';
import type winston from 'winston';
import type { IEmailProvider, SendEmailParams } from '@/types';

export class SmtpEmailService implements IEmailProvider {
  private readonly transporter: nodemailer.Transporter;

  constructor(
    private readonly logger: winston.Logger,
    host: string,
    port: number,
    secure: boolean,
    user: string,
    pass: string,
  ) {
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass } : undefined,
    });
  }

  async send(params: SendEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }> {
    const from = params.from;

    try {
      const info = await this.transporter.sendMail({
        from,
        to: params.to,
        subject: params.subject,
        text: params.body,
        replyTo: params.replyTo || undefined,
        cc: params.cc || undefined,
        bcc: params.bcc || undefined,
      });

      this.logger.info('Email sent via SMTP', { messageId: info.messageId, to: params.to });
      return { success: true, messageId: info.messageId };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.logger.error('SMTP send error', { error: message, to: params.to });
      return { success: false, error: message };
    }
  }

  async verify(): Promise<boolean> {
    try {
      await this.transporter.verify();
      this.logger.info('SMTP connection verified');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.logger.error('SMTP verification failed', { error: message });
      return false;
    }
  }
}
