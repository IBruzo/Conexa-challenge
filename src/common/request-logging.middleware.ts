import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;
const HEALTH_PATHS = new Set(['/health', '/health/']);

interface RequestWithOptionalUser extends Request {
  user?: { id?: string };
}

function resolveRequestId(rawHeader: string | string[] | undefined): string {
  const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (candidate && SAFE_REQUEST_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

export function createRequestLoggingMiddleware(
  logger: Pick<Logger, 'log' | 'warn' | 'error' | 'debug'> = new Logger('HTTP'),
): RequestHandler {
  return (req: RequestWithOptionalUser, res: Response, next: NextFunction) => {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    res.setHeader('X-Request-Id', requestId);

    const startedAt = process.hrtime.bigint();

    res.on('finish', () => {
      const durationMs =
        Math.round((Number(process.hrtime.bigint() - startedAt) / 1_000_000) * 10) /
        10;
      const statusCode = res.statusCode;
      const method = req.method;
      const path = req.path;
      const userId = req.user?.id;

      const meta = {
        requestId,
        method,
        path,
        statusCode,
        durationMs,
        ...(userId ? { userId } : {}),
      };

      if (HEALTH_PATHS.has(path) && statusCode < 400) {
        logger.debug('Health check completed', meta);
        return;
      }

      if (statusCode >= 500) {
        logger.error('HTTP request failed', meta);
      } else if (statusCode >= 400) {
        logger.warn('HTTP request rejected', meta);
      } else {
        logger.log('HTTP request completed', meta);
      }
    });

    next();
  };
}
