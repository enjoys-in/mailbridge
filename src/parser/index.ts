import type { ParsedCommand } from '@/types';

export interface SmartSendArgs {
  to?: string;
  subject?: string;
  body?: string;
  from?: string;
  replyTo?: string;
  cc?: string;
  bcc?: string;
  template?: string;
  provider?: string;
}

export function parseSendInput(args: Record<string, string>): SmartSendArgs {
  const raw = args._raw || '';

  // Template takes priority
  if (args.template) {
    return { to: args.to, template: args.template, subject: args.subject, body: args.body };
  }

  // Format 1: Key-value — parser already extracted to=, subject=, body=
  if (args.to) {
    return {
      to: args.to, subject: args.subject, body: args.body,
      from: args.from, replyTo: args.replyto, cc: args.cc, bcc: args.bcc,
      provider: args.provider,
    };
  }

  // Format 3: Shorthand — t/email s/subject b/body f/from r/replyto
  if (/(?:^|\s)t\/\S/.test(raw)) {
    return parseShorthand(raw);
  }

  // Format 2 & 4: Positional — first token is an email address
  const emailMatch = raw.match(/^([^\s@]+@[^\s]+\.[a-zA-Z]{2,})/);
  if (emailMatch) {
    return parsePositional(emailMatch[1], raw);
  }

  return {};
}

function parseShorthand(input: string): SmartSendArgs {
  const result: SmartSendArgs = {};

  const toMatch = input.match(/(?:^|\s)t\/([^\s]+)/);
  if (toMatch) result.to = toMatch[1];

  const fromMatch = input.match(/(?:^|\s)f\/([^\s]+)/);
  if (fromMatch) result.from = fromMatch[1];

  const replyMatch = input.match(/(?:^|\s)r\/([^\s]+)/);
  if (replyMatch) result.replyTo = replyMatch[1];

  const ccMatch = input.match(/(?:^|\s)c\/([^\s]+)/);
  if (ccMatch) result.cc = ccMatch[1];

  const bccMatch = input.match(/(?:^|\s)bc\/([^\s]+)/);
  if (bccMatch) result.bcc = bccMatch[1];

  // Subject: everything after s/ until the next shorthand key or end
  const subjectMatch = input.match(/(?:^|\s)s\/(.+?)(?=\s+[tbfrc]\/|\s+bc\/|$)/);
  if (subjectMatch) result.subject = subjectMatch[1].trim();

  // Body: everything after b/ to the end (can contain newlines)
  const bodyMatch = input.match(/(?:^|\s)b\/(.+)$/s);
  if (bodyMatch) result.body = bodyMatch[1].trim();

  return result;
}

function parsePositional(email: string, raw: string): SmartSendArgs {
  const afterEmail = raw.slice(raw.indexOf(email) + email.length).trim();

  if (!afterEmail) return { to: email };

  const lines = afterEmail.split('\n');
  const result: SmartSendArgs = { to: email };

  // First non-empty line = subject
  if (lines[0] && lines[0].trim()) {
    result.subject = lines[0].trim();
  }

  // Remaining lines = body
  if (lines.length > 1) {
    const bodyText = lines.slice(1).join('\n').trim();
    if (bodyText) result.body = bodyText;
  }

  return result;
}

export function parseCommand(input: string): ParsedCommand | null {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/') && !trimmed.startsWith('!')) return null;

  const lines = trimmed.split('\n');
  const commandMatch = lines[0].match(/^[/!]([\w]+)/);
  if (!commandMatch) return null;

  const command = commandMatch[1].toLowerCase();
  const rest = trimmed.slice(commandMatch[0].length).trim();
  const args: Record<string, string> = {};

  const subMatch = rest.match(/^(\w+)(?:\s|$)/);
  if (subMatch && !rest.startsWith(`${subMatch[1]}=`)) {
    args._sub = subMatch[1].toLowerCase();
  }

  const kvRegex = /(\w+)=(?:`([^`]*)`|"([^"]*)"|'([^']*)'|(\S+))/g;
  let match: RegExpExecArray | null;
  while ((match = kvRegex.exec(rest)) !== null) {
    args[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? match[5];
  }

  if (!args.body && lines.length > 1) {
    const idx = trimmed.indexOf('\n');
    if (idx !== -1) args.body = trimmed.slice(idx + 1).trim();
  }

  return { command, args, rawBody: rest };
}

export function sanitizeInput(input: string): string {
  // eslint-disable-next-line no-control-regex -- intentionally stripping control characters
  return input.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}
