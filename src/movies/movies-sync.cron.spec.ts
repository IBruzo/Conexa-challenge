import type { ConfigService } from '@nestjs/config';
import type { DataSource, QueryRunner } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../config/env.schema.js';
import { MoviesSyncCron } from './movies-sync.cron.js';
import type { MoviesService } from './movies.service.js';

describe('MoviesSyncCron', () => {
  const createCron = (enableCron: boolean) => {
    const syncFromSwapi = vi.fn().mockResolvedValue({
      synced: 6,
      syncedAt: '2026-01-01T00:00:00.000Z',
    });
    const connect = vi.fn().mockResolvedValue(undefined);
    const query = vi.fn();
    const release = vi.fn().mockResolvedValue(undefined);

    const queryRunner = {
      connect,
      query,
      release,
    } as unknown as QueryRunner;

    const createQueryRunner = vi.fn().mockReturnValue(queryRunner);

    const dataSource = {
      createQueryRunner,
    } as unknown as DataSource;

    const configService = {
      get: vi.fn().mockReturnValue(enableCron),
    } as unknown as ConfigService<EnvConfig, true>;

    const moviesService = {
      syncFromSwapi,
    } as unknown as MoviesService;

    return {
      cron: new MoviesSyncCron(moviesService, configService, dataSource),
      mocks: {
        syncFromSwapi,
        connect,
        query,
        release,
        createQueryRunner,
      },
    };
  };

  it('does nothing when ENABLE_CRON is false', async () => {
    const { cron, mocks } = createCron(false);

    await cron.handleDailySync();

    expect(mocks.createQueryRunner).not.toHaveBeenCalled();
    expect(mocks.syncFromSwapi).not.toHaveBeenCalled();
  });

  it('skips sync when advisory lock is held by another replica', async () => {
    const { cron, mocks } = createCron(true);
    mocks.query.mockResolvedValueOnce([{ locked: false }]);

    await cron.handleDailySync();

    expect(mocks.connect).toHaveBeenCalledTimes(1);
    expect(mocks.syncFromSwapi).not.toHaveBeenCalled();
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });

  it('runs sync and releases advisory lock when lock is acquired', async () => {
    const { cron, mocks } = createCron(true);
    mocks.query
      .mockResolvedValueOnce([{ locked: true }])
      .mockResolvedValueOnce([{ pg_advisory_unlock: true }]);

    await cron.handleDailySync();

    expect(mocks.syncFromSwapi).toHaveBeenCalledTimes(1);
    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.query).toHaveBeenNthCalledWith(
      2,
      'SELECT pg_advisory_unlock($1)',
      [expect.any(Number)],
    );
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });

  it('still releases advisory lock and query runner if sync fails', async () => {
    const { cron, mocks } = createCron(true);
    mocks.query
      .mockResolvedValueOnce([{ locked: true }])
      .mockResolvedValueOnce([{ pg_advisory_unlock: true }]);
    mocks.syncFromSwapi.mockRejectedValueOnce(new Error('SWAPI down'));

    await cron.handleDailySync();

    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });

  it('allows only one replica to run sync when multiple replicas trigger concurrently', async () => {
    let lockHeld = false;
    let releaseSync!: () => void;
    const syncGate = new Promise<void>((resolve) => {
      releaseSync = resolve;
    });

    const syncFromSwapi = vi.fn(async () => {
      await syncGate;
      return { synced: 6, syncedAt: '2026-01-01T00:00:00.000Z' };
    });

    const runners: Array<{ release: ReturnType<typeof vi.fn> }> = [];
    const dataSource = {
      createQueryRunner: vi.fn(() => {
        const release = vi.fn().mockResolvedValue(undefined);
        runners.push({ release });
        return {
          connect: vi.fn().mockResolvedValue(undefined),
          query: vi.fn(async (sql: string) => {
            if (sql.includes('pg_try_advisory_lock')) {
              if (lockHeld) return [{ locked: false }];
              lockHeld = true;
              return [{ locked: true }];
            }
            if (sql.includes('pg_advisory_unlock')) {
              lockHeld = false;
              return [{ pg_advisory_unlock: true }];
            }
            return [];
          }),
          release,
        } as unknown as QueryRunner;
      }),
    } as unknown as DataSource;

    const configService = {
      get: vi.fn().mockReturnValue(true),
    } as unknown as ConfigService<EnvConfig, true>;

    const moviesService = { syncFromSwapi } as unknown as MoviesService;

    const replicaA = new MoviesSyncCron(moviesService, configService, dataSource);
    const replicaB = new MoviesSyncCron(moviesService, configService, dataSource);
    const replicaC = new MoviesSyncCron(moviesService, configService, dataSource);

    const runPromise = Promise.all([
      replicaA.handleDailySync(),
      replicaB.handleDailySync(),
      replicaC.handleDailySync(),
    ]);

    await vi.waitFor(() => {
      expect(syncFromSwapi).toHaveBeenCalledTimes(1);
    });
    releaseSync();
    await runPromise;

    expect(syncFromSwapi).toHaveBeenCalledTimes(1);
    expect(lockHeld).toBe(false);
    expect(runners).toHaveLength(3);
    for (const runner of runners) {
      expect(runner.release).toHaveBeenCalledTimes(1);
    }
  });
});
