import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SwapiClient } from '../swapi/swapi.client.js';
import type { CreateMovieDto } from './dto/create-movie.dto.js';
import type { ListMoviesQueryDto } from './dto/list-movies-query.dto.js';
import {
  MovieResponseDto,
  type PaginatedMoviesResponseDto,
  type SyncMoviesResponseDto,
} from './dto/movie-response.dto.js';
import type { UpdateMovieDto } from './dto/update-movie.dto.js';
import { Movie } from './entities/movie.entity.js';

@Injectable()
export class MoviesService {
  private readonly logger = new Logger(MoviesService.name);

  constructor(
    @InjectRepository(Movie)
    private readonly moviesRepository: Repository<Movie>,
    private readonly swapiClient: SwapiClient,
  ) {}

  async findAll(
    query: Pick<ListMoviesQueryDto, 'page' | 'limit'>,
  ): Promise<PaginatedMoviesResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [movies, total] = await this.moviesRepository.findAndCount({
      order: { releaseDate: 'ASC', title: 'ASC' },
      skip,
      take: limit,
    });

    return {
      data: movies.map((movie) => MovieResponseDto.fromEntity(movie)),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string): Promise<MovieResponseDto> {
    const movie = await this.moviesRepository.findOne({ where: { id } });
    if (!movie) {
      throw new NotFoundException(`Movie with id "${id}" does not exist`);
    }
    return MovieResponseDto.fromEntity(movie);
  }

  async create(dto: CreateMovieDto): Promise<MovieResponseDto> {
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
    const saved = await this.moviesRepository.save(entity);
    this.logger.log('Movie created', { movieId: saved.id });
    return MovieResponseDto.fromEntity(saved);
  }

  async update(id: string, dto: UpdateMovieDto): Promise<MovieResponseDto> {
    const updates = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    ) as UpdateMovieDto;

    if (Object.keys(updates).length === 0) {
      throw new BadRequestException(
        'Update payload cannot be empty. Provide at least one field to update (title, episodeId, openingCrawl, director, producer, releaseDate, or swapiUrl).',
      );
    }

    const result = await this.moviesRepository.update({ id }, updates);
    if (!result.affected) {
      throw new NotFoundException(`Movie with id "${id}" does not exist`);
    }
    this.logger.log('Movie updated', {
      movieId: id,
      fields: Object.keys(updates),
    });
    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const result = await this.moviesRepository.delete({ id });
    if (!result.affected) {
      throw new NotFoundException(`Movie with id "${id}" does not exist`);
    }
    this.logger.log('Movie deleted', { movieId: id });
  }

  async syncFromSwapi(): Promise<SyncMoviesResponseDto> {
    const films = await this.swapiClient.fetchFilms();

    if (films.length > 0) {
      await this.moviesRepository.upsert(films, ['swapiUid']);
    }

    this.logger.log('SWAPI sync completed', { synced: films.length });

    return {
      synced: films.length,
      syncedAt: new Date().toISOString(),
    };
  }
}
