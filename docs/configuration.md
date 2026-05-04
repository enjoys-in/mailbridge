# Configuration

All configuration is via environment variables. Copy `.env.example` to `.env` and set the values you need.

## Required

| Variable | Description |
|----------|-------------|
| `REDIS_URL` | Redis connection URL (e.g. `redis://localhost:6379`) |

Plus at least one email provider and one bot platform enabled.

## Application

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `development` | `development` or `production` |
| `LOG_LEVEL` | `info` | Winston log level (`debug`, `info`, `warn`, `error`) |

## Email Provider

Set `EMAIL_PROVIDER` to `unosend` (default) or `smtp`.

### Unosend API

| Variable | Default | Description |
|----------|---------|-------------|
| `EMAIL_PROVIDER` | `unosend` | Must be `unosend` |
| `UNOSEND_API_KEY` | — | Your Unosend API key (starts with `un_`) |
| `UNOSEND_API_URL` | `https://api.unosend.co` | API base URL (override for self-hosted) |

### SMTP (Nodemailer)

| Variable | Default | Description |
|----------|---------|-------------|
| `EMAIL_PROVIDER` | — | Must be `smtp` |
| `SMTP_HOST` | — | SMTP server hostname |
| `SMTP_PORT` | `587` | SMTP port |
| `SMTP_SECURE` | `false` | `true` for port 465 (implicit TLS) |
| `SMTP_USER` | — | SMTP auth username |
| `SMTP_PASS` | — | SMTP auth password |

Works with Gmail, AWS SES, Mailgun, SendGrid, Postfix, or any standard SMTP server.

## Bot Platforms

Enable one or more. Each needs its own token(s).

### Telegram

| Variable | Default | Description |
|----------|---------|-------------|
| `TELEGRAM_ENABLED` | `false` | Enable Telegram adapter |
| `TELEGRAM_BOT_TOKEN` | — | Token from [@BotFather](https://t.me/BotFather) |

### Slack

| Variable | Default | Description |
|----------|---------|-------------|
| `SLACK_ENABLED` | `false` | Enable Slack adapter |
| `SLACK_BOT_TOKEN` | — | Bot User OAuth token (`xoxb-...`) |
| `SLACK_APP_TOKEN` | — | App-level token (`xapp-...`) for Socket Mode |
| `SLACK_SIGNING_SECRET` | — | Signing secret from app settings |

### Discord

| Variable | Default | Description |
|----------|---------|-------------|
| `DISCORD_ENABLED` | `false` | Enable Discord adapter |
| `DISCORD_BOT_TOKEN` | — | Bot token from Discord Developer Portal |

## Security & Limits

| Variable | Default | Description |
|----------|---------|-------------|
| `WHITELISTED_USERS` | *(empty)* | Comma-separated user IDs. Empty = allow all. |
| `RATE_LIMIT_MAX_REQUESTS` | `10` | Max requests per window per user |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Rate limit sliding window (seconds) |

## Queue (BullMQ)

| Variable | Default | Description |
|----------|---------|-------------|
| `QUEUE_MAX_RETRIES` | `3` | Max retry attempts per failed job |
| `QUEUE_RETRY_DELAY_MS` | `5000` | Base retry delay (exponential backoff) |
| `QUEUE_CONCURRENCY` | `5` | Concurrent worker jobs |
| `QUEUE_RATE_MAX` | `20` | Max jobs processed per rate window |
| `QUEUE_RATE_DURATION_MS` | `1000` | Rate window duration (ms) |
| `QUEUE_REMOVE_ON_COMPLETE` | `1000` | Keep last N completed jobs |
| `QUEUE_REMOVE_ON_FAIL` | `5000` | Keep last N failed jobs |

## Validation

| Variable | Default | Description |
|----------|---------|-------------|
| `MAX_BODY_LENGTH` | `50000` | Max email body characters |
| `MAX_SUBJECT_LENGTH` | `998` | Max subject line characters |

## User Config (Runtime)

Users set their own defaults via the `/config` command in chat:

```
/config from=me@company.com
/config subject="Default Subject" replyTo=reply@company.com
/config show
/config reset
```

These are stored in Redis at `unosend:config:{platform}:{userId}` and persist across restarts.

**Important:** `from` is required before sending. There is no global default — each user must configure their own sender address.
