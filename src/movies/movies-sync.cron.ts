import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MoviesService } from './movies.service.js';

@Injectable()
export class MoviesSyncCron {
  private readonly logger = new Logger(MoviesSyncCron.name);

  constructor(private readonly moviesService: MoviesService) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT)
  async handleDailySync(): Promise<void> {
    try {
      const result = await this.moviesService.syncFromSwapi();
      this.logger.log(`Scheduled SWAPI sync complete: ${result.synced} films`);
    } catch (error) {
      this.logger.error('Scheduled SWAPI sync failed', error);
    }
  }
}
