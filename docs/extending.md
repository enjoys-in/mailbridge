# Extending Unosend

## Adding a New Bot Platform

1. **Create the adapter** at `src/adapters/myplatform.ts`:

```typescript
import { BaseBotAdapter } from '@/adapters/base';

export class MyPlatformAdapter extends BaseBotAdapter {
  readonly platform = 'myplatform';

  async start(): Promise<void> {
    // Initialize your bot client, subscribe to messages
    // On each incoming message, call:
    // const result = await this.handler({ userId, platform: 'myplatform' }, text);
    // Then send result.message back to the user
  }

  async stop(): Promise<void> {
    // Gracefully disconnect
  }

  async sendToUser(userId: string, message: string): Promise<void> {
    // Send a proactive message (used by draft reminders)
  }
}
```

2. **Add config** to `src/config/index.ts`:

```typescript
get myplatformEnabled() { return this.bool('MYPLATFORM_ENABLED'); }
get myplatformToken() { return this.str('MYPLATFORM_TOKEN', ''); }
```

3. **Wire it** in `Application.startAdapters()` in `src/app.ts`:

```typescript
if (this.config.myplatformEnabled) {
  const adapter = new MyPlatformAdapter(this.logger);
  adapter.setHandler(handler);
  await adapter.start();
  this.adapters.push(adapter);
}
```

4. **Add the platform** to the `Platform` type in `src/types/index.ts`:

```typescript
export type Platform = 'telegram' | 'slack' | 'discord' | 'myplatform';
```

5. **Export** from `src/adapters/index.ts`.

## Adding a New Email Provider

1. **Create the provider** at `src/services/my-provider.ts`:

```typescript
import { IEmailProvider, SendEmailParams } from '@/types';

export class MyProviderService implements IEmailProvider {
  constructor(private readonly apiKey: string) {}

  async send(params: SendEmailParams) {
    // Call your API
    return { success: true, messageId: '...' };
  }
}
```

2. **Add config** to `src/config/index.ts`.

3. **Add a case** in `Application.createEmailProvider()` in `src/app.ts`:

```typescript
case 'myprovider':
  return new MyProviderService(this.config.myProviderApiKey);
```

## Adding a New Command

1. **Create the handler** at `src/commands/handlers/mycommand.handler.ts`:

```typescript
import { ICommandHandler, UserContext, CommandResult } from '@/types';

export class MyCommandHandler implements ICommandHandler {
  readonly command = 'mycommand';

  async handle(ctx: UserContext, args: Record<string, string>): Promise<CommandResult> {
    return { success: true, message: 'Response text here' };
  }
}
```

2. **Register** in `Application.start()` in `src/app.ts`:

```typescript
router.register(new MyCommandHandler());
```

The handler is automatically available as `/mycommand` and `!mycommand`.

## Adding a New Middleware

1. **Create the guard** at `src/middleware/my.guard.ts`:

```typescript
import { IMiddleware, UserContext, CommandResult } from '@/types';

export class MyGuard implements IMiddleware {
  async execute(ctx: UserContext): Promise<CommandResult | null> {
    // Return null to pass through, or CommandResult to block
    return null;
  }
}
```

2. **Add to pipeline** in `Application.start()`:

```typescript
pipeline.use(new MyGuard());
```

Middlewares execute in registration order. Return `null` to pass to the next guard.
