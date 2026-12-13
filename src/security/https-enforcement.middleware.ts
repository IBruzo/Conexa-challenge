import type { NextFunction, Request, RequestHandler, Response } from 'express';

export const SAFE_HOST_PATTERN = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;
const REDIRECTABLE_METHODS = new Set(['GET', 'HEAD']);
const HEALTH_PATHS = new Set(['/health', '/health/']);

export interface HttpsEnforcementOptions {
  readonly forceHttps: boolean;
  readonly redirectHost?: string;
}

export function createHttpsEnforcementMiddleware(
  options: HttpsEnforcementOptions,
): RequestHandler {
  if (!options.forceHttps) {
    return (_req: Request, _res: Response, next: NextFunction) => {
      next();
    };
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const method = req.method.toUpperCase();
    if (
      req.secure ||
      (REDIRECTABLE_METHODS.has(method) && HEALTH_PATHS.has(req.path))
    ) {
      next();
      return;
    }

    if (REDIRECTABLE_METHODS.has(method)) {
      const targetHost = options.redirectHost ?? req.headers.host;
      if (!targetHost || !SAFE_HOST_PATTERN.test(targetHost)) {
        res.status(400).json({
          statusCode: 400,
          error: 'Bad Request',
          message: 'Invalid Host header.',
        });
        return;
      }

      const normalizedPath = `/${req.originalUrl.replace(/^\/+/, '')}`;
      res.redirect(308, `https://${targetHost}${normalizedPath}`);
      return;
    }

    res.setHeader('Upgrade', 'TLS/1.2');
    res.setHeader('Connection', 'Upgrade');
    res.status(426).json({
      statusCode: 426,
      error: 'Upgrade Required',
      message: 'HTTPS is required for this endpoint.',
    });
  };
}
