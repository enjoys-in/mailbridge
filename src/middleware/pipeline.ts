import type { IMiddleware, UserContext, CommandResult } from '@/types';

export class MiddlewarePipeline {
  private readonly guards: IMiddleware[] = [];

  use(guard: IMiddleware): this {
    this.guards.push(guard);
    return this;
  }

  async run(ctx: UserContext): Promise<CommandResult | null> {
    for (const guard of this.guards) {
      const result = await guard.execute(ctx);
      if (result) return result;
    }
    return null;
  }
}
