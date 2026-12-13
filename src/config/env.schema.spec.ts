import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.schema.js';

const validBase = {
  JWT_SECRET: 'a-very-strong-random-production-secret-key-9876543210',
};

describe('validateEnv', () => {
  it('defaults to HTTPS off, Swagger on, and trust proxy off in development', () => {
    const env = validateEnv({ ...validBase, NODE_ENV: 'development' });

    expect(env.FORCE_HTTPS).toBe(false);
    expect(env.ENABLE_SWAGGER).toBe(true);
    expect(env.TRUST_PROXY).toBe('false');
    expect(env.CORS_ORIGINS).toEqual([]);
  });

  it('defaults to HTTPS on, Swagger off, and trust proxy 1 in production', () => {
    const env = validateEnv({
      ...validBase,
      NODE_ENV: 'production',
    });

    expect(env.FORCE_HTTPS).toBe(true);
    expect(env.ENABLE_SWAGGER).toBe(false);
    expect(env.TRUST_PROXY).toBe('1');
  });

  it('rejects placeholder JWT_SECRET in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'replace-with-a-strong-secret-at-least-32-chars-long',
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejects non-HTTPS SWAPI_BASE_URL in production', () => {
    expect(() =>
      validateEnv({
        ...validBase,
        NODE_ENV: 'production',
        SWAPI_BASE_URL: 'http://www.swapi.tech/api',
      }),
    ).toThrow(/SWAPI_BASE_URL/);
  });

  it('rejects wildcard CORS_ORIGINS and invalid origins', () => {
    expect(() =>
      validateEnv({ ...validBase, CORS_ORIGINS: '*' }),
    ).toThrow(/Wildcard/);

    expect(() =>
      validateEnv({ ...validBase, CORS_ORIGINS: 'ftp://evil.example' }),
    ).toThrow(/Invalid CORS origin/);
  });

  it('parses explicit CORS_ORIGINS', () => {
    const env = validateEnv({
      ...validBase,
      CORS_ORIGINS: 'https://app.example.com, https://admin.example.com',
    });

    expect(env.CORS_ORIGINS).toEqual([
      'https://app.example.com',
      'https://admin.example.com',
    ]);
  });

  it('rejects unsafe HTTPS_REDIRECT_HOST', () => {
    expect(() =>
      validateEnv({ ...validBase, HTTPS_REDIRECT_HOST: 'evil.com/path' }),
    ).toThrow(/HTTPS_REDIRECT_HOST/);
  });

  it('rejects malformed or zero JWT_TTL values', () => {
    expect(() =>
      validateEnv({ ...validBase, JWT_TTL: 'forever' }),
    ).toThrow(/JWT_TTL/);
    expect(() =>
      validateEnv({ ...validBase, JWT_TTL: '0m' }),
    ).toThrow(/JWT_TTL/);
  });
});
