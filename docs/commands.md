# Commands Reference

All commands work with both `/` and `!` prefix on every platform.

> On Slack, use `!` since `/` is reserved for Slack's built-in slash commands.

## `/start`

Welcome message with quick-start guide. Automatically triggered when a user first messages the bot on Telegram.

## `/send` — Send Email

Four auto-detected input formats:

### Key-Value (explicit)

```
/send to=user@example.com subject="Hello World" body="Message content"
```

Optional: `from=sender@example.com`, `replyTo=reply@example.com`

### Positional (natural)

```
/send user@example.com
Subject line here
Body content goes here.
Multiple lines supported.
```

### Shorthand (quick)

```
/send t/user@example.com s/Hello World b/Message body here
```

Keys: `t/` to, `s/` subject, `b/` body, `f/` from, `r/` replyTo

### Template

```
/send to=user@example.com template=welcome
```

Uses a saved template's subject and body.

## `/compose` — Interactive Wizard

Step-by-step guided email composition with draft persistence.

```
/compose
```

### Flow

1. **To** — Enter recipient email address
2. **Subject** — Enter subject line (type `.` to skip)
3. **Body** — Type message line by line, send `.` or `done` to finish
4. **Confirm** — Preview and choose: `1` Send, `2` Edit, `3` Cancel

### Drafts

- Each session gets a unique draft ID
- Sessions persist in Redis with a **15-minute TTL**
- If you leave and return, `/compose` shows your draft with a resume option
- Type `new` to discard and start fresh
- Type `/cancel` to discard

### Draft Reminders

If a session has been idle for **5+ minutes** and has at least a recipient set:

- The bot sends a proactive reminder via DM
- Shows draft summary (to, subject, body lines, current step, time remaining)
- Only reminds once per session
- Reminder is sent on the same platform where the draft was created

## `/config` — User Defaults

Per-user, per-platform configuration stored permanently in Redis.

```
/config from=me@company.com                           # Set sender (required)
/config subject="Default Subject" replyTo=r@d.com     # Set defaults
/config show                                           # View current
/config reset                                          # Reset all
```

Available keys: `from`, `subject`, `replyTo`

## `/template` — Reusable Templates

Save and reuse email templates.

```
/template save name=welcome subject="Welcome!" body="Hello and welcome."
/template list
/template show name=welcome
/template delete name=welcome
```

Templates are stored per-user in Redis and persist across restarts.

## `/stats` — Analytics

View email send/fail counts.

```
/stats
```

Shows:
- Your personal stats (today + all time)
- Global stats (today + all time)

## `/help`

Display all available commands and their usage.
