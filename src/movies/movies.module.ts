import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SwapiModule } from '../swapi/swapi.module.js';
import { Movie } from './entities/movie.entity.js';
import { MoviesSyncCron } from './movies-sync.cron.js';
import { MoviesController } from './movies.controller.js';
import { MoviesService } from './movies.service.js';
import { MoviePolicy } from './policies/movie.policy.js';

@Module({
  imports: [TypeOrmModule.forFeature([Movie]), SwapiModule],
  controllers: [MoviesController],
  providers: [MoviesService, MoviesSyncCron, MoviePolicy],
  exports: [MoviesService],
})
export class MoviesModule {}
