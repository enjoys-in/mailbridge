# Deployment

## Development

### Prerequisites

- [Bun](https://bun.sh) >= 1.0
- Redis 7+ (local or Docker)
- Bot token(s) for your platform(s)

### Setup

```bash
bun install
cp .env.example .env   # Edit with your credentials
```

### Running

```bash
# Start Redis
docker compose up redis -d

# Development (build + watch)
bun run dev

# Or split terminals:
bun run dev:swc    # SWC file watcher (recompiles on save)
bun run dev:run    # Bun --watch (restarts on dist/ changes)
```

### Type-checking

```bash
bun run typecheck   # tsc --noEmit
```

## Production

### Standalone

```bash
bun run build
bun start
```

### Docker Compose (recommended)

```bash
docker compose up -d
```

This starts:
- **Redis** (7-alpine) with AOF persistence
- **Unosend** app built with multi-stage Bun Dockerfile

### Dockerfile

Multi-stage build:
1. `install` — Installs production dependencies
2. `build` — Compiles TypeScript with SWC
3. `release` — Minimal runtime image with Bun

### Environment

Pass configuration via `.env` file (referenced by `env_file` in docker-compose) or individual environment variables.

The `REDIS_URL` is overridden in docker-compose to use the internal Docker network:

```yaml
environment:
  - REDIS_URL=redis://redis:6379
```

## Graceful Shutdown

The application handles `SIGINT` and `SIGTERM` signals:

1. Stops the draft reminder service timer
2. Stops all bot adapters (Telegram polling, Slack socket, Discord client)
3. Closes the BullMQ worker (drains in-flight jobs)
4. Closes the BullMQ queue connection
5. Disconnects Redis

## Health Checks

Redis health is checked via `redis-cli ping` in docker-compose. The app service depends on Redis being healthy before starting.

## Scaling Notes

- The BullMQ worker supports configurable concurrency (`QUEUE_CONCURRENCY`) and rate limiting (`QUEUE_RATE_MAX`)
- Redis is the single shared state store — all services are stateless
- Multiple app instances can run against the same Redis, but each should have unique bot tokens (only one process can poll a Telegram bot at a time)
- The draft reminder service uses Redis SCAN, which is safe for multiple instances (reminders are idempotent — `reminded` flag prevents duplicates)
