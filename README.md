# 📨 Unosend

Production-ready multi-platform bot system for sending emails via chat commands. Supports **Telegram**, **Slack**, and **Discord** with a modular adapter architecture, **dynamic per-user email providers** (Unosend, Resend, SendGrid, custom SMTP), queue-based delivery, subscription-gated premium features, and draft compose with automatic reminders.

> **Docs:** See the [docs/](docs/) folder for detailed guides on architecture, extending, and deployment.

## Features

### Multi-Platform Bot Support
- **Telegram** — Long-polling adapter with native `/command` menu, reply-to-message compose, Markdown formatting
- **Slack** — Socket Mode via `@slack/bolt`, `!` prefix (since `/` is reserved), app mention support
- **Discord** — `discord.js` adapter with DM support, activity status, `/` and `!` prefix

### Email Delivery
- **Dynamic per-user providers** — Each user chooses and configures their own email provider via `/setup` or `/config`
- **4 providers built-in** — Unosend REST API, Resend, SendGrid, and custom SMTP (Nodemailer)
- **Queue-based sending** — All emails pass through BullMQ/SQLite queue with configurable concurrency, rate limiting, and exponential backoff retries
- **Per-job provider resolution** — Each queued email carries the user's provider config; the worker resolves the correct provider at send time
- **4 send formats** — Key-value, positional (multiline), shorthand (`t/s/b/f/r/c/bc/`), and template-based
- **CC/BCC support** — Add CC and BCC recipients inline (`cc=`, `bcc=`), via shorthand (`c/`, `bc/`), or as saved defaults
- **Display name format** — Use `Name <email>` (RFC 5322) for from, to, cc, and bcc fields
- **Reusable templates** — Save, list, show, delete per-user templates

### Quick Setup (`/setup`)
- **INI-style template** — Configure everything in one message: sender, provider, API key, SMTP credentials
- **Copy-paste friendly** — `/setup` shows a pre-filled template; fill in your values and send
- **Supports all providers** — Unosend, Resend, SendGrid, or custom SMTP in a single setup message

### Subscription & Plans
- **Subscription-gated custom SMTP** — Custom SMTP requires an active subscription; API-based providers (Unosend, Resend, SendGrid) are always available
- **Toggle via env** — `SUBSCRIPTION_ENABLED=false` disables subscription checks (all users get full access)
- **HTTP API for management** — `POST /api/subscription` to add/remove subscriptions by Telegram username, protected by Bearer token auth

### Interactive Compose Wizard (`/compose`)
- **Step-by-step guided flow** — To → CC/BCC (optional) → Subject → Body → Preview → Confirm/Edit/Cancel
- **Draft persistence** — Each session gets a unique ID and is stored with a 15-minute TTL
- **Resumable sessions** — Return to `/compose` and pick up where you left off
- **Draft reminders** — Background cron (60s interval) sends a proactive DM if a draft is idle for 5+ minutes

### User Configuration
- **Per-user, per-platform** — `/config from=... subject=... replyTo=... cc=... bcc=...` stored permanently
- **Display name format** — `/config from="Venkat <you@domain.com>"` with RFC 5322 `Name <email>` support
- **Provider config** — `/config provider=unosend apiKey=xxx` or use `/setup` for full configuration
- **Show / Reset** — `/config show` and `/config reset`

### Security & Rate Limiting
- **Whitelist enforcement** — Optional `WHITELISTED_USERS` env var restricts access
- **Sliding-window rate limiting** — Per-user via sorted sets, configurable max/window
- **Input validation** — Zod schemas for email, config keys, body/subject length limits
- **Input sanitization** — Control characters stripped from all input

### Observability
- **Winston structured logging** — Service-tagged JSON logs with configurable level
- **Email analytics** — Per-user and global send/fail counters (today + all time) via `/stats`
- **Startup table** — Boot-time console output showing config, adapters, subscription mode, and email stats

### Architecture Quality
- **SOLID principles** — Single responsibility, interface segregation, dependency inversion throughout
- **Constructor DI** — All dependencies injected, no module-level singletons
- **Strategy Pattern** — Email provider selected per-user at runtime via `ProviderFactory` → `IEmailProvider`; storage via `IKeyValueStore`; queue via `IJobQueue`
- **Registry pattern** — `CommandRouter.register()` for extensible commands
- **Chain of Responsibility** — Middleware pipeline (auth → rate limit)
- **Graceful shutdown** — SIGINT/SIGTERM drain all connections, workers, and timers

### Storage & Queue (Adapter Pattern)

The system uses an adapter pattern for both key-value storage and job queues:

| Layer | Primary (Redis available) | Fallback (no Redis) |
|-------|--------------------------|---------------------|
| **Key-Value Store** | Redis (ioredis) | RocksDB (rocksdb / level) |
| **Job Queue** | BullMQ (Redis-backed) | SQLite3 (better-sqlite3) |

Both backends implement the same base interface so the application code is backend-agnostic:

```
IKeyValueStore                     IJobQueue
├── get(key)                       ├── enqueue(name, data, opts)
├── set(key, value, ttl?)         ├── process(handler)
├── delete(key)                    ├── close()
├── hget / hset / hgetall          └── (events: completed, failed)
├── scan(pattern)
├── pipeline()
└── close()

Implementations:                   Implementations:
├── RedisStore (ioredis)           ├── BullMQQueue (bullmq)
└── RocksDBStore (level)           └── SQLiteQueue (better-sqlite3)
```

**Selection logic:** If `REDIS_URL` is set and reachable → Redis + BullMQ. Otherwise → RocksDB + SQLite. Override with `STORAGE_BACKEND=rocksdb` or `QUEUE_BACKEND=sqlite`.

### Deployment
- **Bun runtime** — Fast startup, native TypeScript support
- **SWC compiler** — Sub-second builds, watch mode for development
- **Docker Compose** — Redis + app in one `docker compose up`, with persistent volumes for Redis and RocksDB
- **Multi-stage Dockerfile** — Minimal production image with Bun

## Architecture

```
┌──────────────┐    ┌──────────────┐    ┌──────────────┐
│   Telegram   │    │    Slack     │    │   Discord    │
│   Adapter    │    │   Adapter    │    │   Adapter    │
└──────┬───────┘    └──────┬───────┘    └──────┬───────┘
       │                   │                   │
       └───────────────────┼───────────────────┘
                           │
                  ┌────────▼────────┐
                  │   Middleware     │
                  │ Pipeline        │
                  │ (Auth → Rate)   │
                  └────────┬────────┘
                           │
                  ┌────────▼────────┐
                  │ Command Router  │
                  └────────┬────────┘
                           │
         ┌─────────┬───────┼───────┬──────────┬──────────┬──────────┐
         │         │       │       │          │          │          │
      /start   /help   /config   /send   /template   /stats    /setup
                                  │
                         ┌────────▼────────┐
                         │  /compose       │
                         │  (wizard + draft│
                         │   reminders)    │
                         └─────────────────┘
                           │
                  ┌────────▼────────┐
                  │  Job Queue      │
                  │  (BullMQ/SQLite)│
                  └────────┬────────┘
                           │
                  ┌────────▼────────┐
                  │    Worker       │ ← Retry w/ Exponential Backoff
                  └────────┬────────┘
                           │
                  ┌────────▼────────┐
                  │ ProviderFactory │ ← Resolves per-job
                  └────────┬────────┘
                           │
        ┌──────────┬───────┼───────┬──────────┐
        │          │       │       │          │
   ┌────▼────┐ ┌──▼───┐ ┌─▼──┐ ┌──▼───┐ ┌───▼────┐
   │ Unosend │ │Resend│ │Send│ │Custom│ │ (more) │
   │  API    │ │ API  │ │Grid│ │ SMTP │ │        │
   └─────────┘ └──────┘ └────┘ └──────┘ └────────┘
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | [Bun](https://bun.sh) |
| Language | TypeScript (strict) |
| Compiler | [SWC](https://swc.rs) (watch mode for dev) |
| Linter | [ESLint](https://eslint.org) (typescript-eslint, flat config) |
| Cache / State | [Redis](https://redis.io) (ioredis) / [RocksDB](https://github.com/Level/level) |
| Job Queue | [BullMQ](https://bullmq.io) (Redis) / [SQLite](https://github.com/JoshuaWise/better-sqlite3) |
| Email (API) | [Unosend](https://unosend.co), [Resend](https://resend.com), [SendGrid](https://sendgrid.com) |
| Email (SMTP) | [Nodemailer](https://nodemailer.com) |
| Validation | [Zod](https://zod.dev) |
| Logging | [Winston](https://github.com/winstonjs/winston) |
| Bots | node-telegram-bot-api, @slack/bolt, discord.js |

## Quick Start

### Prerequisites

- [Bun](https://bun.sh) >= 1.0
- Redis 7+
- Bot token(s) for your platform(s)
- Email provider credentials (Unosend API key **or** SMTP server)

### 1. Clone & Install

```bash
git clone <repo-url> && cd unosend
bun install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` — at minimum set:
- One bot: e.g. `TELEGRAM_ENABLED=true` + `TELEGRAM_BOT_TOKEN`
- Optionally: `UNOSEND_API_KEY` for default fallback provider
- Optionally: `SUBSCRIPTION_ENABLED=true` + `HTTP_API_SECRET` for subscription management

> Users configure their own email provider via `/setup` or `/config provider=...` in chat.

### 3. Start Redis

```bash
# Docker
docker compose up redis -d

# Or local
redis-server
```

### 4. Run

**Single-process mode** (bot + worker together, default):
```bash
# Development (build + watch)
bun run dev

# Production
bun run build
bun start
```

**Separate worker process** (recommended for production):
```bash
# Terminal 1 — Bot (no worker)
WORKER_ENABLED=false bun start

# Terminal 2 — Worker only
bun run start:worker
```

Development with separate worker:
```bash
bun run dev:swc          # SWC watch mode (builds both)
bun run dev:run          # Bot with --watch
bun run dev:worker       # Worker with --watch (separate terminal)
```

### 5. Docker (Full Stack)

```bash
docker compose up -d
```

The compose file runs the bot and worker as **separate containers**:
- `unosend` — Bot process (`WORKER_ENABLED=false`)
- `worker` — Email worker process (`bun dist/worker.js`)
- `redis` — Shared Redis backend

Persistent volumes: `redis_data` (Redis), `rocksdb_data:/app/data` (RocksDB + SQLite).

## Commands

All commands work with both `/` and `!` prefix across every platform.
On Slack, use `!` prefix since `/` is reserved for Slack's built-in slash commands.

| Command | Description |
|---------|-------------|
| `/start` | Welcome message & quick start guide |
| `/setup` | Quick setup via INI template (provider, sender, credentials) |
| `/send` | Send an email (4 input formats) |
| `/compose` | Interactive step-by-step email wizard (resumable) |
| `/draft` | View your active draft (resume by replying) |
| `/cancel` | Discard active compose draft |
| `/config` | Set/view/reset user defaults and provider settings |
| `/template` | Save, list, show, or delete email templates |
| `/stats` | View email statistics (yours + global, today + all time) |
| `/help` | Show all commands and usage |

> **First-time setup:** Use `/setup` to configure your provider and sender in one step. Or set individually: `/config from=you@domain.com` + `/config provider=unosend apiKey=xxx`.

### `/send` — Send an email (4 formats)

Unosend auto-detects the format you use. Pick whichever feels natural.

**Format 1 — Key-Value** (explicit, full control):
```
/send to=user@example.com subject="Hello World" body="This is the message"
```

**Format 2 — Positional** (email first, then subject, then body):
```
/send user@example.com
Subject line here
Body content goes here.
It can span multiple lines.
```

**Format 3 — Shorthand** (quick flags):
```
/send t/user@example.com s/Hello World b/Message body here
```

Shorthand keys: `t/` = to, `s/` = subject, `b/` = body, `f/` = from, `r/` = replyTo, `c/` = cc, `bc/` = bcc

**With CC/BCC:**
```
/send to=user@example.com cc=boss@example.com bcc=archive@example.com subject="Report" body="See attached."
```

**With display name (RFC 5322):**
```
/config from="Venkat <you@domain.com>"
/send to="John <john@example.com>" subject="Hello" body="Hi John!"
```

**Using a template:**
```
/send to=user@example.com template=welcome
```

### `/compose` — Interactive wizard (resumable)

Zero syntax to remember. The bot asks for each field one at a time:

```
You:  /compose
Bot:  📨 Step 1/3 — Who do you want to send to?
You:  john@example.com
Bot:  📨 CC/BCC (optional) — Add cc=/bcc= or . to skip
You:  cc=boss@example.com
Bot:  📨 Step 2/3 — Subject? (type . to skip)
You:  Monthly Report
Bot:  📨 Step 3/3 — Type your message. Send . when done.
You:  Hi John,
You:  Here's the monthly report.
You:  Best regards
You:  .
Bot:  📨 Preview — To: john@example.com | Subject: Monthly Report
      1 Send now  |  2 Edit  |  3 Cancel
You:  1
Bot:  ✅ Email queued!
```

**Resume support:** Sessions are stored in Redis with a 15-min TTL and a unique draft ID. If you leave mid-compose and come back:
```
You:  /compose
Bot:  📨 You have a draft in progress!
      • Draft ID: abc12345
      • To: john@example.com
      • Subject: Monthly Report
      • Step: body
      • Expires in ~12min
      Reply to continue, or:
      `new` — Start a fresh email
      `/cancel` — Discard this draft
```

**Reply-to-message:** On Telegram, you can reply directly to any bot message to continue your session — no need to type a command.

- Type `/cancel` anytime to abort
- Body is collected message-by-message — send `.` or `done` when finished
- `new` restarts the wizard from scratch
- **Draft reminders:** If you go idle for 5+ minutes with an in-progress draft, the bot sends a reminder with your draft summary and expiry time

### `/config` — Persistent user defaults

User configuration is stored permanently (per-platform, per-user). It survives restarts.

```
/config from=me@company.com subject="Default Subject" replyTo=reply@company.com
/config cc=team@company.com bcc=archive@company.com
/config from="Venkat <me@company.com>"
/config show
/config reset
```

**Provider settings** (also editable via `/config`):
```
/config provider=unosend apiKey=un_xxxxxxxxxxxx
/config provider=resend apiKey=re_xxxxxxxxxxxx
/config provider=sendgrid apiKey=SG.xxxxxxxxxxxx
/config provider=custom host=smtp.gmail.com port=587 username=user password=pass secure=TLS
/config provider           # show current provider
/config providers          # list all available providers
```

### `/setup` — Quick Setup (INI Template)

Configure everything in one message. Run `/setup` to see the template, fill in your values, and send:

**For API providers (Unosend, Resend, SendGrid):**
```
/setup
From: you@domain.com
Provider: unosend
Api-Key: un_xxxxxxxxxxxx
```

**For custom SMTP (requires subscription):**
```
/setup
From: you@domain.com
Provider: custom
Host: smtp.gmail.com
Port: 587
Username: you@gmail.com
Password: your-app-password
DefaultFrom: you@gmail.com
Secure: TLS
```

Supported `Secure` values: `SSL`, `TLS`, `false`

### `/template` — Reusable templates

Templates are stored permanently per-user.

```
/template save name=welcome subject="Welcome!" body="Hello and welcome to our service."
/template list
/template show name=welcome
/template delete name=welcome
```

### `/stats` — Email analytics

Shows your personal stats, global today stats, and all-time totals.

```
/stats
```

### `/help` — Show usage

```
/help
```

## Project Structure

```
src/
├── index.ts                    # Bootstrap & signal handlers (bot + optional worker)
├── worker.ts                   # Standalone email worker entry point
├── app.ts                      # Composition root (DI wiring)
├── config/index.ts             # AppConfig class (all .env getters)
├── types/index.ts              # Interfaces & types
├── lib/
│   ├── logger.ts               # Winston logger factory
│   ├── store/
│   │   ├── types.ts            # IKeyValueStore, IPipelineChain interfaces
│   │   ├── redis-store.ts      # Redis adapter (ioredis)
│   │   ├── rocksdb-store.ts    # RocksDB adapter (level)
│   │   ├── factory.ts          # createStore() backend selector
│   │   └── index.ts            # Barrel exports
│   └── queue/
│       ├── types.ts            # IJobQueue, IJobWorker interfaces
│       ├── bullmq-queue.ts     # BullMQ adapter
│       ├── sqlite-queue.ts     # SQLite3 adapter (better-sqlite3)
│       ├── factory.ts          # createJobQueue/createJobWorker
│       └── index.ts            # Barrel exports
├── adapters/
│   ├── base.ts                 # BaseBotAdapter (abstract)
│   ├── telegram.ts             # Telegram polling adapter
│   ├── slack.ts                # Slack Bolt socket-mode adapter
│   ├── discord.ts              # Discord.js adapter
│   └── index.ts                # Barrel exports
├── http/
│   └── server.ts               # HTTP API (subscription management)
├── middleware/
│   ├── pipeline.ts             # MiddlewarePipeline (chain of IMiddleware)
│   ├── auth.guard.ts           # Whitelist-based auth guard
│   └── rate-limit.guard.ts     # Sliding-window rate limit guard
├── parser/index.ts             # Command parser (key=value, quotes, multiline)
├── validators/index.ts         # InputValidator class (Zod)
├── commands/
│   ├── router.ts               # CommandRouter (registry pattern)
│   └── handlers/
│       ├── start.handler.ts    # /start (welcome)
│       ├── help.handler.ts     # /help
│       ├── setup.handler.ts    # /setup (INI-style quick config)
│       ├── config.handler.ts   # /config [show|reset|provider|providers|key=value]
│       ├── send.handler.ts     # /send (4 formats)
│       ├── compose.handler.ts  # /compose (interactive wizard)
│       ├── template.handler.ts # /template [save|list|show|delete]
│       └── stats.handler.ts    # /stats
├── services/
│   ├── email.ts                # Unosend REST provider
│   ├── smtp.ts                 # SMTP/Nodemailer provider
│   ├── providers/
│   │   ├── types.ts            # ProviderType, ProviderConfig, PROVIDER_FIELDS
│   │   ├── factory.ts          # ProviderFactory (creates IEmailProvider per config)
│   │   ├── resend.ts           # Resend REST provider
│   │   ├── sendgrid.ts         # SendGrid REST provider
│   │   └── index.ts            # Barrel exports
│   ├── provider-store.ts       # Per-user provider config storage
│   ├── subscription.ts         # Subscription service (plan gating)
│   ├── config-store.ts         # Per-user config (hash)
│   ├── conversation.ts         # Compose session state (15-min TTL)
│   ├── draft-reminder.ts       # Cron-like draft reminder service
│   ├── template-store.ts       # User templates
│   ├── rate-limiter.ts         # Sliding window (sorted set)
│   └── analytics.ts            # Send/fail counters (hash)
└── queue/
    ├── email-queue.ts          # Job Queue (producer)
    └── email-worker.ts         # Job Worker (consumer, per-job provider resolution)
```

## Email Providers

Unosend supports **4 email providers**, all configured per-user via `/setup` or `/config`. No server-level env vars needed for email — each user brings their own credentials.

| Provider | Type | Credentials | Subscription Required |
|----------|------|-------------|----------------------|
| `unosend` | REST API | `apiKey` | No |
| `resend` | REST API | `apiKey` | No |
| `sendgrid` | REST API | `apiKey` | No |
| `custom` | SMTP (Nodemailer) | `host`, `port`, `username`, `password` | **Yes** (when enabled) |

### Unosend (default)

```
/config provider=unosend apiKey=un_xxxxxxxxxxxx
```

Uses the [Unosend REST API](https://docs.unosend.co/api-reference/emails/send-email) with Bearer token auth. If no user-level config is set, falls back to the app-level `UNOSEND_API_KEY` env var.

### Resend

```
/config provider=resend apiKey=re_xxxxxxxxxxxx
```

Uses the [Resend REST API](https://resend.com/docs/api-reference/emails/send-email).

### SendGrid

```
/config provider=sendgrid apiKey=SG.xxxxxxxxxxxx
```

Uses the [SendGrid v3 Mail Send API](https://docs.sendgrid.com/api-reference/mail-send/mail-send).

### Custom SMTP (Nodemailer)

```
/setup
From: you@domain.com
Provider: custom
Host: smtp.gmail.com
Port: 587
Username: you@gmail.com
Password: your-app-password
Secure: TLS
```

Uses [Nodemailer](https://nodemailer.com) for direct SMTP delivery. Works with any SMTP server (Gmail, AWS SES, Mailgun, self-hosted, etc.). **Requires an active subscription** when `SUBSCRIPTION_ENABLED=true`.

### Subscription Management

When `SUBSCRIPTION_ENABLED=true`, custom SMTP is gated behind a subscription check. Manage subscriptions via the HTTP API:

```bash
# Add subscription
curl -X POST http://localhost:3100/api/subscription \
  -H "Authorization: Bearer YOUR_API_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"action":"add","username":"@telegram_user","plan":"pro"}'

# Remove subscription
curl -X POST http://localhost:3100/api/subscription \
  -H "Authorization: Bearer YOUR_API_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"action":"remove","username":"@telegram_user"}'
```

When `SUBSCRIPTION_ENABLED=false` (default), all users have unrestricted access to all providers including custom SMTP.

## Configuration Reference

### Application

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NODE_ENV` | No | `development` | Environment |
| `LOG_LEVEL` | No | `info` | Winston log level |
| `REDIS_URL` | No | *(empty)* | Redis connection URL (enables Redis+BullMQ) |
| `STORAGE_BACKEND` | No | `redis`\* | `redis` or `rocksdb` |
| `ROCKSDB_PATH` | No | `./data/unosend.db` | RocksDB database path |
| `QUEUE_BACKEND` | No | `bullmq`\* | `bullmq` or `sqlite` |
| `SQLITE_QUEUE_PATH` | No | `./data/unosend-queue.db` | SQLite queue database path |

\* Auto-selects `rocksdb`/`sqlite` when `REDIS_URL` is empty.

### Email & Subscriptions

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `UNOSEND_API_KEY` | No | *(empty)* | Default/fallback Unosend API key |
| `UNOSEND_API_URL` | No | `https://api.unosend.co` | Unosend API base URL |
| `SUBSCRIPTION_ENABLED` | No | `false` | Gate custom SMTP behind subscriptions |
| `HTTP_API_ENABLED` | No | `false` | Enable HTTP API for subscription management |
| `HTTP_API_PORT` | No | `3100` | HTTP API port |
| `HTTP_API_SECRET` | If API enabled | — | Bearer token for HTTP API auth |

### Bot Platforms

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `TELEGRAM_ENABLED` | No | `false` | Enable Telegram adapter |
| `TELEGRAM_BOT_TOKEN` | If enabled | — | Telegram Bot API token |
| `SLACK_ENABLED` | No | `false` | Enable Slack adapter |
| `SLACK_BOT_TOKEN` | If enabled | — | Slack Bot OAuth token |
| `SLACK_APP_TOKEN` | If enabled | — | Slack App-level token |
| `SLACK_SIGNING_SECRET` | If enabled | — | Slack signing secret |
| `DISCORD_ENABLED` | No | `false` | Enable Discord adapter |
| `DISCORD_BOT_TOKEN` | If enabled | — | Discord bot token |

### Security & Limits

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `WHITELISTED_USERS` | No | *(empty = all)* | Comma-separated user IDs |
| `RATE_LIMIT_MAX_REQUESTS` | No | `10` | Max requests per window |
| `RATE_LIMIT_WINDOW_SECONDS` | No | `60` | Rate limit window |

### Queue

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `QUEUE_MAX_RETRIES` | No | `3` | Max retry attempts |
| `QUEUE_RETRY_DELAY_MS` | No | `5000` | Base retry delay |
| `QUEUE_CONCURRENCY` | No | `5` | Concurrent worker jobs |
| `QUEUE_RATE_MAX` | No | `20` | Max jobs per rate window |
| `QUEUE_RATE_DURATION_MS` | No | `1000` | Rate window duration |
| `QUEUE_REMOVE_ON_COMPLETE` | No | `1000` | Keep N completed jobs |
| `QUEUE_REMOVE_ON_FAIL` | No | `5000` | Keep N failed jobs |
| `WORKER_ENABLED` | No | `true` | Run email worker in-process. Set `false` to run separately via `bun dist/worker.js` |

### Validation

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `MAX_BODY_LENGTH` | No | `50000` | Max email body chars |
| `MAX_SUBJECT_LENGTH` | No | `998` | Max subject chars |

## Startup Console

On boot, Unosend prints a table with the current configuration and email stats:

```
┌──────────────────────────────────────────────────┐
│  📨 Unosend MailBridge Started                   │
├──────────────────────────────────────────────────┤
│  Environment              development            │
│  Email Provider           Dynamic (per-user)     │
│  Subscription Mode        DISABLED (all access)  │
│  Storage Backend          ROCKSDB                │
│  Queue Backend            SQLITE                 │
│  Queue Concurrency        5                      │
│  Rate Limit               10 req / 60s           │
│  HTTP API                 port 3100              │
│  Adapters                 telegram               │
├──────────────────────────────────────────────────┤
│  Email Stats                                     │
├──────────────────────────────────────────────────┤
│  Emails Sent (Today)      0                      │
│  Emails Failed (Today)    0                      │
│  Emails Sent (All Time)   0                      │
│  Emails Failed (All Time) 0                      │
└──────────────────────────────────────────────────┘
```

## Data Persistence

All user data is stored in the key-value store (Redis or RocksDB):

| Data | Key Pattern | Storage |
|------|-------------|---------|
| User config | `unosend:config:{platform}:{userId}` | Hash (from, subject, replyTo, cc, bcc) |
| Provider config | `unosend:provider:{platform}:{userId}` | JSON string (provider, apiKey, SMTP, etc.) |
| Subscriptions | `unosend:sub:{platform}:{userId}` | JSON string (plan, activatedAt) |
| Templates | `unosend:templates:{platform}:{userId}:{name}` | JSON string |
| Analytics | `unosend:analytics:global` / `...:user:{platform}:{userId}` | Hash counters |
| Rate limits | `unosend:ratelimit:{platform}:{userId}` | Sorted set (sliding window) |
| Compose drafts | `unosend:compose:{platform}:{userId}` | JSON string (15-min TTL) |

Config and templates have **no TTL** — they persist across restarts. Rate limit keys expire automatically. Compose drafts expire after 15 minutes of inactivity.

## Design Principles

- **SOLID** — Each class has a single responsibility; handlers/guards/providers follow interfaces; open for extension via registries
- **Dependency Injection** — All services receive dependencies via constructors; no module-level singletons
- **Strategy Pattern** — Email provider selected at runtime (`EmailService` vs `SmtpEmailService`) behind `IEmailProvider`
- **Chain of Responsibility** — `MiddlewarePipeline` chains auth → rate limit guards
- **Registry Pattern** — `CommandRouter.register()` for adding commands without modifying the router

## Security

- **Whitelist enforcement** — Only configured user IDs can interact
- **Rate limiting** — Sliding window per-user via sorted sets
- **Subscription gating** — Custom SMTP requires active subscription (when enabled)
- **HTTP API auth** — Subscription endpoint protected by Bearer token
- **Input validation** — All inputs validated with Zod
- **Input sanitization** — Control characters stripped
- **Secret isolation** — All credentials via environment variables; user provider credentials stored encrypted-at-rest in KV store

## Reliability

- **Queue-based delivery** — All emails pass through BullMQ or SQLite queue
- **Per-job provider resolution** — Each job carries provider config; worker resolves at send time
- **Exponential backoff** — Failed jobs retry with increasing delays
- **Concurrency control** — Worker limited to configurable concurrent jobs
- **Throughput limiting** — Configurable rate limit on the worker
- **Graceful shutdown** — SIGINT/SIGTERM handlers drain all connections

## Cross-Platform Behavior

| Feature | Telegram | Slack | Discord |
|---------|----------|-------|---------|
| Command prefix | `/` or `!` | `!` recommended (`/` may conflict) | `/` or `!` |
| Non-command text | Routes to active compose session | Routes to active compose session | Routes to active compose session |
| Reply-to-message | Reply to any bot message to continue | — | — |
| Bot menu | Native command menu via `setMyCommands` | — | Activity status: `/help for commands` |
| DM support | Yes | Yes (via DM to bot) | Yes |
| Channel support | Yes | Yes (mention or DM) | Yes |
| Parse mode | Markdown | Plain text | Plain text |
| Compose resume | Yes (Redis, 15-min TTL) | Yes | Yes |
| Draft reminders | Yes (proactive DM) | Yes (proactive DM) | Yes (proactive DM) |

## Adding a New Platform

1. Create `src/adapters/myplatform.ts` extending `BaseBotAdapter`
2. Implement `start()`, `stop()`, and `sendToUser()` methods
3. Call `this.handler(ctx, text)` on incoming messages
4. Add config getters to `AppConfig`
5. Wire the adapter in `Application.startAdapters()`

## Adding a New Email Provider

1. Create `src/services/my-provider.ts` implementing `IEmailProvider`
2. Add config getters to `AppConfig`
3. Add a case in `Application.createEmailProvider()`

## License

MIT
