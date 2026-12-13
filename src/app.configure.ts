import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { createRequestLoggingMiddleware } from './common/request-logging.middleware.js';
import type { EnvConfig } from './config/env.schema.js';
import { createHttpsEnforcementMiddleware } from './security/https-enforcement.middleware.js';

function parseTrustProxy(value: string): boolean | number | string {
  if (value === 'false') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

export function configureApp(
  app: NestExpressApplication,
  config: ConfigService<EnvConfig, true>,
): void {
  const forceHttps = config.get('FORCE_HTTPS', { infer: true });
  const redirectHost = config.get('HTTPS_REDIRECT_HOST', { infer: true });
  const trustProxy = config.get('TRUST_PROXY', { infer: true });
  const corsOrigins = config.get('CORS_ORIGINS', { infer: true });
  const enableSwagger = config.get('ENABLE_SWAGGER', { infer: true });

  app.disable('x-powered-by');
  app.set('trust proxy', parseTrustProxy(trustProxy));

  app.use(createRequestLoggingMiddleware());

  app.use(
    createHttpsEnforcementMiddleware({
      forceHttps,
      redirectHost,
    }),
  );

  app.use(
    helmet({
      hsts: forceHttps
        ? {
            maxAge: 31_536_000,
            includeSubDomains: true,
          }
        : false,
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      contentSecurityPolicy: enableSwagger ? false : undefined,
    }),
  );

  app.useBodyParser('json', { limit: '100kb' });

  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  });

  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Conexa Star Wars Movies API')
      .setDescription(
        'Backend API for managing Star Wars movies synchronized from swapi.tech with JWT authentication and RBAC (REGULAR vs ADMIN).',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }
}
