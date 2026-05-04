import { z } from 'zod';

const emailSchema = z.string().email('Invalid email address');

export class InputValidator {
  constructor(
    private readonly maxBodyLength: number,
    private readonly maxSubjectLength: number,
  ) {}

  validateEmail(email: string): { valid: boolean; error?: string } {
    const result = emailSchema.safeParse(email);
    return result.success ? { valid: true } : { valid: false, error: result.error.errors[0].message };
  }

  validateSendParams(args: Record<string, string>): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!args.to) {
      errors.push('Missing required field: to');
    } else {
      for (const email of args.to.split(',').map((e) => e.trim())) {
        const r = this.validateEmail(email);
        if (!r.valid) errors.push(`Invalid email "${email}": ${r.error}`);
      }
    }

    if (!args.body && !args.template) errors.push('Missing required field: body (or template)');
    if (args.body && args.body.length > this.maxBodyLength) errors.push(`Body exceeds max length of ${this.maxBodyLength}`);
    if (args.subject && args.subject.length > this.maxSubjectLength) errors.push(`Subject exceeds max length of ${this.maxSubjectLength}`);

    return { valid: errors.length === 0, errors };
  }

  isValidConfigKey(key: string): boolean {
    return ['from', 'subject', 'replyto'].includes(key.toLowerCase());
  }
}
