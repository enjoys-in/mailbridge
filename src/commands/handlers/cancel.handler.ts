import type { ICommandHandler, UserContext, CommandResult } from '@/types';
import type { ConversationManager } from '@/services/conversation';

export class CancelHandler implements ICommandHandler {
  readonly command = 'cancel';

  constructor(private readonly conversation: ConversationManager) {}

  async handle(ctx: UserContext): Promise<CommandResult> {
    const session = await this.conversation.getSession(ctx);
    if (!session) {
      return { success: true, message: '📋 No active draft to cancel.' };
    }

    await this.conversation.clearSession(ctx);
    return { success: true, message: '❌ Compose cancelled.' };
  }
}
