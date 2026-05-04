/** Supported email provider types */
export type ProviderType = 'unosend' | 'resend' | 'sendgrid' | 'custom';

export const ALL_PROVIDERS: ProviderType[] = ['unosend', 'resend', 'sendgrid', 'custom'];

/** What the user needs to configure per provider */
export const PROVIDER_FIELDS: Record<ProviderType, { required: string[]; optional: string[] }> = {
  unosend:  { required: ['apiKey'], optional: [] },
  resend:   { required: ['apiKey'], optional: [] },
  sendgrid: { required: ['apiKey'], optional: [] },
  custom:   { required: ['host', 'port', 'username', 'password'], optional: ['secure', 'defaultFrom'] },
};

/** Persisted per-user provider configuration */
export interface ProviderConfig {
  provider: ProviderType;
  apiKey?: string;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  secure?: 'ssl' | 'tls' | 'false';
  defaultFrom?: string;
}

export function isProviderType(val: string): val is ProviderType {
  return ALL_PROVIDERS.includes(val as ProviderType);
}

/** Validate a provider config has all required fields */
export function validateProviderConfig(cfg: ProviderConfig): string[] {
  const errors: string[] = [];
  const meta = PROVIDER_FIELDS[cfg.provider];

  for (const field of meta.required) {
    const val = cfg[field as keyof ProviderConfig];
    if (val === undefined || val === '') {
      errors.push(`Missing required field: \`${field}\``);
    }
  }

  if (cfg.provider === 'custom' && cfg.port !== undefined) {
    if (isNaN(cfg.port) || cfg.port < 1 || cfg.port > 65535) {
      errors.push('Port must be between 1 and 65535');
    }
  }

  return errors;
}
