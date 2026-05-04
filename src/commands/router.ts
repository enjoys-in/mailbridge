import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import { parseCommand, sanitizeInput } from '@/parser';

export class CommandRouter {
  private readonly handlers = new Map<string, ICommandHandler>();

  register(handler: ICommandHandler): this {
    this.handlers.set(handler.command, handler);
    return this;
  }

  async route(ctx: UserContext, rawInput: string): Promise<CommandResult> {
    const input = sanitizeInput(rawInput);
    const parsed = parseCommand(input);

    if (!parsed) {
      return { success: false, message: '❌ Invalid command. Type `/help` or `!help` for usage.' };
    }

    const handler = this.handlers.get(parsed.command);
    if (!handler) {
      return { success: false, message: `❌ Unknown command: \`${parsed.command}\`. Type \`/help\` or \`!help\`.` };
    }

    parsed.args._raw = parsed.rawBody || '';
    return handler.handle(ctx, parsed.args);
  }
}
