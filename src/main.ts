import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './app.configure.js';
import { AppModule } from './app.module.js';
import type { EnvConfig } from './config/env.schema.js';

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new ConsoleLogger({
      json: isProduction,
      logLevels: isProduction
        ? ['log', 'warn', 'error', 'fatal']
        : ['log', 'warn', 'error', 'fatal', 'debug'],
      redact: ['password', 'passwordHash', 'authorization', 'accessToken', 'token'],
    }),
  });

  const config = app.get(ConfigService<EnvConfig, true>);
  configureApp(app, config);

  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const port = config.get('PORT', { infer: true });
  await app.listen(port, '0.0.0.0');

  const logger = new Logger('Bootstrap');
  logger.log('Application listening', {
    port,
    env: config.get('NODE_ENV', { infer: true }),
    swaggerEnabled: config.get('ENABLE_SWAGGER', { infer: true }),
  });
}
await bootstrap();
