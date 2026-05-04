# Architecture

## Overview

Unosend follows a clean, layered architecture with strict separation of concerns. Every layer communicates through interfaces, and all dependencies are injected via constructors — no module-level singletons.

## Layers

```
  Adapters (Telegram / Slack / Discord)
       │
       ▼
  Middleware Pipeline (Auth → Rate Limit)
       │
       ▼
  Command Router ──► Handlers (/send, /compose, /config, etc.)
       │                  │
       ▼                  ▼
  Services (ConversationManager, ConfigStore, TemplateStore, Analytics)
       │
       ▼
  Queue (BullMQ) ──► Worker ──► Email Provider (Unosend API / SMTP)
       │
       ▼
  Redis (ioredis)
```

## Design Patterns

### Strategy Pattern — Email Providers

The `IEmailProvider` interface abstracts email delivery. Two implementations exist:

- **`EmailService`** — Unosend REST API (`POST /emails` with Bearer token)
- **`SmtpEmailService`** — Nodemailer (any SMTP server)

Selected at runtime via `EMAIL_PROVIDER` env var in the composition root (`app.ts`).

### Registry Pattern — Command Router

`CommandRouter.register(handler)` adds command handlers without modifying the router. Each handler implements `ICommandHandler` with a `command` property and `handle()` method.

### Chain of Responsibility — Middleware Pipeline

`MiddlewarePipeline` chains guards that run before command execution:

1. **AuthGuard** — Checks user against whitelist (if configured)
2. **RateLimitGuard** — Sliding-window rate limiter via Redis sorted sets

Each middleware returns `null` to pass through, or a `CommandResult` to short-circuit.

### Dependency Injection — Composition Root

All wiring happens in `Application.start()` inside `app.ts`. Services receive their dependencies through constructors. No service creates its own dependencies.

## Composition Root Flow

```typescript
// Simplified flow in app.ts
config → logger → redis
redis → configStore, templateStore, rateLimiter, analytics, conversationManager
config → emailProvider (strategy selection)
emailProvider → emailQueue, emailWorker
configStore + emailQueue + analytics → sendHandler
conversationManager → composeHandler
handlers → commandRouter
guards → middlewarePipeline
middlewarePipeline + commandRouter + conversationManager → messageHandler
messageHandler → adapters
conversationManager + adapters → draftReminderService
```

## Background Services

### Email Worker

BullMQ worker consuming from the `unosend-email` queue. Features:

- Configurable concurrency (`QUEUE_CONCURRENCY`)
- Exponential backoff retries (`QUEUE_MAX_RETRIES`, `QUEUE_RETRY_DELAY_MS`)
- Throughput limiting (`QUEUE_RATE_MAX` / `QUEUE_RATE_DURATION_MS`)
- Auto-cleanup of completed/failed jobs

### Draft Reminder Service

Interval-based service that checks for idle compose sessions every 60 seconds:

- Scans all active `unosend:compose:*` keys via Redis SCAN
- Sends a reminder after 5 minutes of inactivity (once per session)
- Only triggers if the session has meaningful progress (`to` field set)
- Routes notifications through the platform-specific adapter's `sendToUser()` method
- Sessions auto-expire after 15 minutes (Redis TTL)

## Message Routing Flow

```
Incoming message
  │
  ├─ Has active compose session? → ComposeHandler.continueSession()
  │
  ├─ Starts with / or ! ? → Middleware Pipeline → Command Router → Handler
  │
  └─ Plain text (no session, no command) → Ignored (empty response)
```
