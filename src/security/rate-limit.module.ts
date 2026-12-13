import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { EnvConfig } from '../config/env.schema.js';

interface RequestWithOptionalUser {
  user?: { id?: string };
  ip?: string;
}

// Import after AuthenticationModule so req.user is populated for per-user keys.
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvConfig, true>) => ({
        throttlers: [
          {
            ttl: config.get('THROTTLE_TTL_MS', { infer: true }),
            limit: config.get('THROTTLE_LIMIT', { infer: true }),
          },
        ],
        getTracker: (req: RequestWithOptionalUser) =>
          req.user?.id ? `user:${req.user.id}` : `ip:${req.ip ?? 'unknown'}`,
      }),
    }),
  ],
  providers: [
    ThrottlerGuard,
    { provide: APP_GUARD, useExisting: ThrottlerGuard },
  ],
  exports: [ThrottlerGuard],
})
export class RateLimitModule {}
