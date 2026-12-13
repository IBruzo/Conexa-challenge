import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import type { EnvConfig } from '../config/env.schema.js';
import { MoviesService } from './movies.service.js';

const SWAPI_SYNC_ADVISORY_LOCK_KEY = 74839201;

@Injectable()
export class MoviesSyncCron {
  private readonly logger = new Logger(MoviesSyncCron.name);

  constructor(
    private readonly moviesService: MoviesService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly dataSource: DataSource,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleDailySync(): Promise<void> {
    if (!this.configService.get('ENABLE_CRON', { infer: true })) {
      return;
    }

    const queryRunner = this.dataSource.createQueryRunner();
    let locked = false;

    try {
      await queryRunner.connect();
      const rows = (await queryRunner.query(
        'SELECT pg_try_advisory_lock($1) AS locked',
        [SWAPI_SYNC_ADVISORY_LOCK_KEY],
      )) as Array<{ locked: boolean }>;

      locked = rows[0]?.locked === true;
      if (!locked) {
        this.logger.log(
          'Skipping scheduled SWAPI sync: lock held by another replica',
        );
        return;
      }

      const result = await this.moviesService.syncFromSwapi();
      this.logger.log(`Scheduled SWAPI sync complete: ${result.synced} films`);
    } catch (error) {
      this.logger.error('Scheduled SWAPI sync failed', error);
    } finally {
      if (locked) {
        try {
          await queryRunner.query('SELECT pg_advisory_unlock($1)', [
            SWAPI_SYNC_ADVISORY_LOCK_KEY,
          ]);
        } catch (unlockError) {
          this.logger.error(
            'Failed to release SWAPI sync advisory lock',
            unlockError,
          );
        }
      }
      await queryRunner.release();
    }
  }
}
