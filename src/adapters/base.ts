import type winston from 'winston';
import type { UserContext, CommandResult } from '@/types';

export type MessageHandler = (ctx: UserContext, text: string) => Promise<CommandResult>;

export interface BotAdapter {
  readonly platform: string;
  start(): Promise<void>;
  stop(): Promise<void>;
  /** Send a proactive message to a user (used by reminders) */
  sendToUser(userId: string, message: string): Promise<void>;
}

export abstract class BaseBotAdapter implements BotAdapter {
  abstract readonly platform: string;
  protected handler!: MessageHandler;
  protected readonly logger: winston.Logger;

  constructor(logger: winston.Logger) {
    this.logger = logger;
  }

  setHandler(handler: MessageHandler): void {
    this.handler = handler;
  }

  abstract start(): Promise<void>;
  abstract stop(): Promise<void>;
  abstract sendToUser(userId: string, message: string): Promise<void>;
}
