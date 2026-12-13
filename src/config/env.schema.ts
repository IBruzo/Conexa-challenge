import type { Duration } from '@nestjs/authentication';
import { z } from 'zod';
import { SAFE_HOST_PATTERN } from '../security/https-enforcement.middleware.js';

const DEFAULT_JWT_SECRET_PLACEHOLDER =
  'replace-with-a-strong-secret-at-least-32-chars-long';

const optionalBooleanFromEnv = z
  .preprocess((val) => {
    if (val === undefined || val === '') return undefined;
    if (typeof val === 'boolean') return String(val);
    return val;
  }, z.enum(['true', 'false']).optional())
  .transform((val) => (val === undefined ? undefined : val === 'true'));

const parseCorsOrigins = (raw: string): string[] =>
  raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z
    .string()
    .url()
    .default('postgresql://postgres:postgres@localhost:5432/conexa_movies'),
  DATABASE_SSL: optionalBooleanFromEnv.transform((val) => val ?? false),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters for HS256'),
  JWT_TTL: z
    .string()
    .regex(
      /^[1-9]\d*(ms|s|m|h|d|w)$/,
      'JWT_TTL must be a positive duration such as 15m, 1h, or 7d',
    )
    .default('15m')
    .transform((val) => val as Duration),
  SWAPI_BASE_URL: z.string().url().default('https://www.swapi.tech/api'),
  SWAPI_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  ENABLE_CRON: optionalBooleanFromEnv.transform((val) => val ?? true),
  FORCE_HTTPS: optionalBooleanFromEnv,
  HTTPS_REDIRECT_HOST: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val === '' ? undefined : val)),
  TRUST_PROXY: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val === '' ? undefined : val)),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform(parseCorsOrigins),
  ENABLE_SWAGGER: optionalBooleanFromEnv,
  THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
});

export const envSchema = baseEnvSchema
  .superRefine((data, ctx) => {
    if (
      data.HTTPS_REDIRECT_HOST !== undefined &&
      !SAFE_HOST_PATTERN.test(data.HTTPS_REDIRECT_HOST)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['HTTPS_REDIRECT_HOST'],
        message: 'HTTPS_REDIRECT_HOST must be a valid hostname (optional :port)',
      });
    }

    for (const origin of data.CORS_ORIGINS) {
      if (origin === '*') {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: 'Wildcard "*" is not allowed in CORS_ORIGINS; list explicit origins',
        });
        continue;
      }
      try {
        const parsed = new URL(origin);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          throw new Error('Invalid protocol');
        }
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: `Invalid CORS origin: "${origin}"`,
        });
      }
    }

    if (data.NODE_ENV === 'production') {
      if (data.JWT_SECRET === DEFAULT_JWT_SECRET_PLACEHOLDER) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET must not use the example placeholder in production',
        });
      }
      if (!data.SWAPI_BASE_URL.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['SWAPI_BASE_URL'],
          message: 'SWAPI_BASE_URL must use https:// in production',
        });
      }
    }
  })
  .transform((data) => ({
    ...data,
    FORCE_HTTPS: data.FORCE_HTTPS ?? (data.NODE_ENV === 'production'),
    ENABLE_SWAGGER: data.ENABLE_SWAGGER ?? (data.NODE_ENV !== 'production'),
    TRUST_PROXY:
      data.TRUST_PROXY ?? (data.NODE_ENV === 'production' ? '1' : 'false'),
  }));

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
