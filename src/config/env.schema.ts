import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z
    .string()
    .url()
    .default('postgresql://postgres:postgres@localhost:5432/conexa_movies'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters for HS256'),
  JWT_TTL: z.string().default('15m'),
  SWAPI_BASE_URL: z.string().url().default('https://www.swapi.tech/api'),
  SWAPI_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  ENABLE_CRON: z
    .preprocess(
      (val) => (typeof val === 'boolean' ? String(val) : val),
      z.enum(['true', 'false']).default('true'),
    )
    .transform((val) => val === 'true'),
  ADMIN_EMAIL: z.string().email().default('admin@conexa.local'),
  ADMIN_PASSWORD: z.string().min(8).default('Admin1234!'),
  ADMIN_NAME: z.string().min(1).default('Admin User'),
});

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
