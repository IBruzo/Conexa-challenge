import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { createRequestLoggingMiddleware } from './request-logging.middleware.js';

function createMockReqRes(overrides: {
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  statusCode?: number;
  userId?: string;
} = {}) {
  const req = {
    method: overrides.method ?? 'GET',
    path: overrides.path ?? '/movies',
    headers: overrides.headers ?? {},
    ...(overrides.userId ? { user: { id: overrides.userId } } : {}),
  } as unknown as Request;

  const emitter = new EventEmitter();
  const headers = new Map<string, string>();
  const res = Object.assign(emitter, {
    statusCode: overrides.statusCode ?? 200,
    setHeader: vi.fn((name: string, value: string) => {
      headers.set(name.toLowerCase(), value);
    }),
  }) as unknown as Response;

  return { req, res, headers, emitter };
}

describe('createRequestLoggingMiddleware', () => {
  const createLoggerMock = () => ({
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  });

  it('adopts a safe incoming X-Request-Id and logs structured metadata on finish', () => {
    const logger = createLoggerMock();
    const middleware = createRequestLoggingMiddleware(logger);
    const { req, res, headers, emitter } = createMockReqRes({
      method: 'POST',
      path: '/movies',
      headers: { 'x-request-id': 'req_abc-123.45' },
      statusCode: 201,
      userId: 'user-uuid-1',
    });
    const next = vi.fn();

    middleware(req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(headers.get('x-request-id')).toBe('req_abc-123.45');

    emitter.emit('finish');

    expect(logger.log).toHaveBeenCalledWith(
      'HTTP request completed',
      expect.objectContaining({
        requestId: 'req_abc-123.45',
        method: 'POST',
        path: '/movies',
        statusCode: 201,
        userId: 'user-uuid-1',
        durationMs: expect.any(Number),
      }),
    );
  });

  it('replaces unsafe incoming X-Request-Id values with a generated UUID', () => {
    const logger = createLoggerMock();
    const middleware = createRequestLoggingMiddleware(logger);
    const { req, res, headers, emitter } = createMockReqRes({
      headers: { 'x-request-id': 'bad\r\ninjected header' },
    });

    middleware(req, res, vi.fn());
    const generatedId = headers.get('x-request-id');

    expect(generatedId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    emitter.emit('finish');
    expect(logger.log).toHaveBeenCalledWith(
      'HTTP request completed',
      expect.objectContaining({ requestId: generatedId }),
    );
  });

  it('routes 4xx to warn, 5xx to error, and healthy /health probes to debug', () => {
    const logger = createLoggerMock();
    const middleware = createRequestLoggingMiddleware(logger);

    const warnCase = createMockReqRes({ path: '/movies/1', statusCode: 403 });
    middleware(warnCase.req, warnCase.res, vi.fn());
    warnCase.emitter.emit('finish');
    expect(logger.warn).toHaveBeenCalledWith(
      'HTTP request rejected',
      expect.objectContaining({ statusCode: 403 }),
    );

    const errorCase = createMockReqRes({ path: '/movies/sync', statusCode: 502 });
    middleware(errorCase.req, errorCase.res, vi.fn());
    errorCase.emitter.emit('finish');
    expect(logger.error).toHaveBeenCalledWith(
      'HTTP request failed',
      expect.objectContaining({ statusCode: 502 }),
    );

    const healthCase = createMockReqRes({ path: '/health', statusCode: 200 });
    middleware(healthCase.req, healthCase.res, vi.fn());
    healthCase.emitter.emit('finish');
    expect(logger.debug).toHaveBeenCalledWith(
      'Health check completed',
      expect.objectContaining({ path: '/health', statusCode: 200 }),
    );
    expect(logger.log).not.toHaveBeenCalled();
  });
});
