import { z } from 'zod';

const emailSchema = z.string().email('Invalid email address');

/**
 * Extracts the bare email from formats like:
 *   - user@domain.com
 *   - Name <user@domain.com>
 *   - "Name" <user@domain.com>
 *   - Slack: <mailto:user@domain.com|user@domain.com>
 */
function extractEmail(input: string): string {
  // Slack mailto format: <mailto:email|email>
  const slackMatch = input.match(/<mailto:([^|>]+)(?:\|[^>]+)?>/);
  if (slackMatch) return slackMatch[1].trim();

  const match = input.match(/<([^>]+)>/);
  return match ? match[1].trim() : input.trim();
}

export class InputValidator {
  constructor(
    private readonly maxBodyLength: number,
    private readonly maxSubjectLength: number,
  ) {}

  /**
   * Validates a single email or "Name <email>" address.
   */
  validateEmail(input: string): { valid: boolean; error?: string } {
    const email = extractEmail(input);
    const result = emailSchema.safeParse(email);
    return result.success ? { valid: true } : { valid: false, error: result.error.errors[0].message };
  }

  /**
   * Validates a comma-separated list of emails (supports Name <email> format).
   */
  validateEmailList(list: string): string[] {
    const errors: string[] = [];
    for (const entry of this.splitAddresses(list)) {
      const r = this.validateEmail(entry);
      if (!r.valid) errors.push(`Invalid email "${entry}": ${r.error}`);
    }
    return errors;
  }

  /**
   * Splits a comma-separated address list, respecting "Name <email>" format.
   */
  splitAddresses(input: string): string[] {
    return input.split(',').map((e) => e.trim()).filter(Boolean);
  }

  validateSendParams(args: Record<string, string>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!args.to) {
      errors.push('Missing required field: to');
    } else {
      errors.push(...this.validateEmailList(args.to));
    }

    if (args.cc) errors.push(...this.validateEmailList(args.cc));
    if (args.bcc) errors.push(...this.validateEmailList(args.bcc));

    if (!args.body && !args.template) errors.push('Missing required field: body (or template)');
    if (args.body && args.body.length > this.maxBodyLength) errors.push(`Body exceeds max length of ${this.maxBodyLength}`);
    if (args.subject && args.subject.length > this.maxSubjectLength) errors.push(`Subject exceeds max length of ${this.maxSubjectLength}`);

    return { valid: errors.length === 0, errors };
  }

  isValidConfigKey(key: string): boolean {
    return ['from', 'subject', 'replyto', 'cc', 'bcc'].includes(key.toLowerCase());
  }

  isValidProviderKey(key: string): boolean {
    return ['provider', 'apikey', 'host', 'port', 'username', 'password', 'secure', 'defaultfrom'].includes(key.toLowerCase());
  }
}
