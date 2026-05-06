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

**How to get your Telegram Bot Token:**

1. Open Telegram and search for **@BotFather** (or go to https://t.me/BotFather)
2. Send `/newbot`
3. Enter a **display name** for your bot (e.g. `MailBridge`)
4. Enter a **username** ending in `bot` (e.g. `mailbridge_bot`)
5. BotFather replies with a token like `110201543:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw`
6. Copy this token → set it as `TELEGRAM_BOT_TOKEN` in your `.env`

Optional but recommended:

7. Send `/setdescription` → select your bot → enter a short description
8. Send `/setcommands` → select your bot → paste:
   ```
   start - Welcome & quick start guide
   send - Send email
   compose - Compose email step-by-step
   config - Set defaults
   template - Manage templates
   stats - View email statistics
   help - Show all commands
   ```

> The app also registers commands automatically on startup, but doing it in BotFather ensures they appear even before the bot is running.

---

### Slack

| Variable | Default | Description |
|----------|---------|-------------|
| `SLACK_ENABLED` | `false` | Enable Slack adapter |
| `SLACK_BOT_TOKEN` | — | Bot User OAuth token (`xoxb-...`) |
| `SLACK_APP_TOKEN` | — | App-level token (`xapp-...`) for Socket Mode |
| `SLACK_SIGNING_SECRET` | — | Signing secret from app settings |

**How to get your Slack tokens:**

1. Go to https://api.slack.com/apps → **Create New App** → **From scratch**
2. Enter an app name (e.g. `MailBridge`) and select your workspace → **Create App**

**Signing Secret:**

3. On the **Basic Information** page → scroll to **App Credentials**
4. Copy **Signing Secret** → set as `SLACK_SIGNING_SECRET`

**Bot Token (xoxb-):**

5. Go to **OAuth & Permissions** in the left sidebar
6. Under **Scopes → Bot Token Scopes**, add:
   - `chat:write` — send messages
   - `commands` — handle slash commands
   - `app_mentions:read` — respond to @mentions
   - `im:history` — read DM messages
   - `im:write` — open DMs
7. Scroll up → **Install to Workspace** → **Allow**
8. Copy the **Bot User OAuth Token** (`xoxb-...`) → set as `SLACK_BOT_TOKEN`

**App-Level Token (xapp-):**

9. Go to **Basic Information** → scroll to **App-Level Tokens**
10. Click **Generate Token and Scopes**
11. Name it (e.g. `socket-mode`) and add scope `connections:write`
12. Click **Generate** → copy the token (`xapp-...`) → set as `SLACK_APP_TOKEN`

**Enable Socket Mode:**

13. Go to **Socket Mode** in the left sidebar → toggle **Enable Socket Mode** ON

**Register Slash Commands:**

14. Go to **Slash Commands** → **Create New Command** for each:

| Command | Description | Usage Hint |
|---------|-------------|------------|
| `/start` | Welcome & quick start | |
| `/send` | Send email | `to=email subject="..." body="..."` |
| `/compose` | Compose email wizard | |
| `/config` | Set defaults | `from=you@domain.com` |
| `/setup` | Provider setup wizard | |
| `/template` | Manage templates | `save\|list\|show\|delete` |
| `/stats` | View statistics | |
| `/help` | Show all commands | |
| `/draft` | Show current draft | |
| `/cancel` | Cancel compose session | |

**Enable Events (for DM support):**

15. Go to **Event Subscriptions** → toggle ON
16. Under **Subscribe to bot events**, add:
    - `message.im` — DMs to the bot
    - `app_mention` — @mentions in channels
17. Click **Save Changes**

> **Note:** MailBridge uses Socket Mode so you do NOT need a public URL or request URL.

---

### Discord

| Variable | Default | Description |
|----------|---------|-------------|
| `DISCORD_ENABLED` | `false` | Enable Discord adapter |
| `DISCORD_BOT_TOKEN` | — | Bot token from Discord Developer Portal |

**How to get your Discord Bot Token:**

1. Go to https://discord.com/developers/applications → **New Application**
2. Enter a name (e.g. `MailBridge`) → **Create**

**Get the Bot Token:**

3. Go to **Bot** in the left sidebar
4. Click **Reset Token** (or **Add Bot** if not yet created)
5. Copy the token → set as `DISCORD_BOT_TOKEN`
6. Under **Privileged Gateway Intents**, enable:
   - **Message Content Intent** — required to read message text
7. Click **Save Changes**

**Set Bot Permissions & Invite:**

8. Go to **OAuth2** → **URL Generator**
9. Under **Scopes**, check:
   - `bot`
   - `applications.commands`
10. Under **Bot Permissions**, check:
    - `Send Messages`
    - `Send Messages in Threads`
    - `Read Message History`
    - `Use Slash Commands`
11. Copy the generated URL at the bottom
12. Open it in your browser → select your server → **Authorize**

> The app automatically registers slash commands globally on startup. They may take up to 1 hour to appear in all servers (Discord caches globally-registered commands).

**Test it:**

13. In your Discord server or DM the bot, type `/help`
14. Slash commands: `/send`, `/compose`, `/config`, `/setup`, `/stats`, `/template`, `/help`
15. Text commands also work in DMs (e.g. `/send to=x@y.com subject=Hi body=Hello`)

---

### Microsoft Teams

| Variable | Default | Description |
|----------|---------|-------------|
| `TEAMS_ENABLED` | `false` | Enable Teams adapter |
| `TEAMS_APP_ID` | — | Azure Bot app ID |
| `TEAMS_APP_PASSWORD` | — | Azure Bot app password (client secret) |
| `TEAMS_PORT` | `3978` | HTTP port for the bot endpoint |

**How to get your Teams Bot credentials:**

**Step 1 — Register an Azure Bot:**

1. Go to https://portal.azure.com → search **Azure Bot** → **Create**
2. Fill in:
   - **Bot handle:** `MailBridge` (or any unique name)
   - **Subscription / Resource Group:** select yours
   - **Pricing tier:** F0 (Free) for testing
   - **Microsoft App ID:** select **Create new**
3. Click **Review + create** → **Create**

**Step 2 — Get App ID and Password:**

4. After creation, go to your Azure Bot resource
5. Go to **Configuration** in the left sidebar
6. Copy **Microsoft App ID** → set as `TEAMS_APP_ID`
7. Click **Manage Password** (links to Azure AD app registrations)
8. Go to **Certificates & secrets** → **New client secret**
9. Add a description, pick expiry → **Add**
10. Copy the **Value** (shown only once) → set as `TEAMS_APP_PASSWORD`

**Step 3 — Configure the Messaging Endpoint:**

11. Back in Azure Bot → **Configuration**
12. Set **Messaging endpoint** to:
    ```
    https://your-domain.com/api/messages
    ```
    (This must be publicly accessible — use ngrok for local dev: `ngrok http 3978`)

**Step 4 — Enable Teams Channel:**

13. In Azure Bot → **Channels** → click **Microsoft Teams** → **Apply**

**Step 5 — Create the Teams App Package:**

14. Create a `manifest.json`:
    ```json
    {
      "$schema": "https://developer.microsoft.com/en-us/json-schemas/teams/v1.17/MicrosoftTeams.schema.json",
      "manifestVersion": "1.17",
      "version": "1.0.0",
      "id": "<your TEAMS_APP_ID>",
      "developer": {
        "name": "Your Org",
        "websiteUrl": "https://example.com",
        "privacyUrl": "https://example.com/privacy",
        "termsOfUseUrl": "https://example.com/terms"
      },
      "name": { "short": "MailBridge" },
      "description": {
        "short": "Send emails from Teams",
        "full": "Send emails via chat commands in Microsoft Teams"
      },
      "icons": { "outline": "outline.png", "color": "color.png" },
      "bots": [{
        "botId": "<your TEAMS_APP_ID>",
        "scopes": ["personal", "team", "groupChat"],
        "commandLists": [{
          "scopes": ["personal"],
          "commands": [
            { "title": "help", "description": "Show all commands" },
            { "title": "send", "description": "Send an email" },
            { "title": "compose", "description": "Compose step-by-step" },
            { "title": "config", "description": "Set defaults" },
            { "title": "setup", "description": "Provider setup" },
            { "title": "stats", "description": "View statistics" }
          ]
        }]
      }]
    }
    ```
15. Zip `manifest.json` + two icon PNGs (192x192 `color.png`, 32x32 `outline.png`) into `mailbridge-teams.zip`

**Step 6 — Install in Teams:**

16. Open Microsoft Teams → **Apps** → **Manage your apps** → **Upload a custom app**
17. Select your zip → **Add**
18. Chat with the bot: type `/help`

> **Local development:** Use `ngrok http 3978` and set the ngrok URL as your messaging endpoint. Remember to update it each time ngrok restarts (unless using a fixed subdomain).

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
