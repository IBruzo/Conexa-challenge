import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SwapiClient } from '../swapi/swapi.client.js';
import type { CreateMovieDto } from './dto/create-movie.dto.js';
import type { UpdateMovieDto } from './dto/update-movie.dto.js';
import { Movie } from './entities/movie.entity.js';

export interface SyncMoviesResult {
  synced: number;
  syncedAt: string;
}

@Injectable()
export class MoviesService {
  constructor(
    @InjectRepository(Movie)
    private readonly moviesRepository: Repository<Movie>,
    private readonly swapiClient: SwapiClient,
  ) {}

  findAll(): Promise<Movie[]> {
    return this.moviesRepository.find({
      order: { releaseDate: 'ASC', title: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Movie> {
    const movie = await this.moviesRepository.findOne({ where: { id } });
    if (!movie) {
      throw new NotFoundException(`Movie with id "${id}" not found`);
    }
    return movie;
  }

  create(dto: CreateMovieDto): Promise<Movie> {
    const entity = this.moviesRepository.create({
      title: dto.title,
      episodeId: dto.episodeId ?? null,
      openingCrawl: dto.openingCrawl ?? null,
      director: dto.director,
      producer: dto.producer,
      releaseDate: dto.releaseDate,
      swapiUrl: dto.swapiUrl ?? null,
      swapiUid: null,
    });
    return this.moviesRepository.save(entity);
  }

  async update(id: string, dto: UpdateMovieDto): Promise<Movie> {
    const result = await this.moviesRepository.update({ id }, dto);
    if (!result.affected) {
      throw new NotFoundException(`Movie with id "${id}" not found`);
    }
    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const result = await this.moviesRepository.delete({ id });
    if (!result.affected) {
      throw new NotFoundException(`Movie with id "${id}" not found`);
    }
  }

  async syncFromSwapi(): Promise<SyncMoviesResult> {
    const films = await this.swapiClient.fetchFilms();

    if (films.length > 0) {
      await this.moviesRepository.upsert(films, ['swapiUid']);
    }

    return {
      synced: films.length,
      syncedAt: new Date().toISOString(),
    };
  }
}
