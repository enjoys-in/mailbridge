import type { ProviderConfig } from '@/services/providers/types';
export type { ProviderConfig } from '@/services/providers/types';

export type Platform = 'telegram' | 'slack' | 'discord' | 'teams';

export interface UserContext {
  userId: string;
  platform: Platform;
  username?: string;
}

export interface UserConfig {
  from?: string;
  subject?: string;
  replyTo?: string;
  cc?: string;
  bcc?: string;
}

export interface SendEmailParams {
  to: string;
  subject: string;
  body: string;
  from?: string;
  replyTo?: string;
  cc?: string;
  bcc?: string;
}

export interface EmailJob {
  id: string;
  user: UserContext;
  params: SendEmailParams;
  providerConfig?: ProviderConfig;
  attempts: number;
  createdAt: number;
}

export interface Template {
  name: string;
  subject?: string;
  body: string;
  createdBy: string;
  createdAt: number;
}

export interface ComposeSession {
  id: string;
  step: 'to' | 'cc' | 'subject' | 'body' | 'confirm';
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  bodyLines: string[];
  providerName?: string;
  createdAt: number;
  lastActiveAt: number;
  reminded: boolean;
}

export interface ParsedCommand {
  command: string;
  args: Record<string, string>;
  rawBody?: string;
}

export interface CommandResult {
  success: boolean;
  message: string;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetInSeconds: number;
}

export interface AnalyticsSnapshot {
  totalSent: number;
  totalFailed: number;
  sentToday: number;
  failedToday: number;
}

export interface ICommandHandler {
  readonly command: string;
  handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> | CommandResult;
}

export interface IMiddleware {
  execute(ctx: UserContext): Promise<CommandResult | null> | CommandResult | null;
}

export interface IEmailProvider {
  send(params: SendEmailParams): Promise<{ success: boolean; messageId?: string; error?: string }>;
}
