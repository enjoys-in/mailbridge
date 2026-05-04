import winston from 'winston';
import type { AppConfig } from '@/config';

export function createLogger(config: AppConfig): winston.Logger {
  return winston.createLogger({
    level: config.logLevel,
    format: winston.format.combine(
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      config.isProduction
        ? winston.format.json()
        : winston.format.combine(winston.format.colorize(), winston.format.simple())
    ),
    defaultMeta: { service: 'unosend' },
    transports: [new winston.transports.Console()],
  });
}
