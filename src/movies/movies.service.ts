import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { isPgUniqueViolation } from '../database/pg-errors.js';
import { SwapiClient } from '../swapi/swapi.client.js';
import type { SwapiMoviePayload } from '../swapi/swapi.types.js';
import type { CreateMovieDto } from './dto/create-movie.dto.js';
import {
  MovieSortField,
  SortOrder,
  type ListMoviesQueryDto,
} from './dto/list-movies-query.dto.js';
import {
  MovieResponseDto,
  type PaginatedMoviesResponseDto,
  type SyncMoviesResponseDto,
} from './dto/movie-response.dto.js';
import type { UpdateMovieDto } from './dto/update-movie.dto.js';
import { Movie } from './entities/movie.entity.js';

const SORT_COLUMN_MAP: Record<MovieSortField, string> = {
  [MovieSortField.RELEASE_DATE]: 'movie.releaseDate',
  [MovieSortField.TITLE]: 'movie.title',
  [MovieSortField.EPISODE_ID]: 'movie.episodeId',
  [MovieSortField.CREATED_AT]: 'movie.createdAt',
};

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

@Injectable()
export class MoviesService {
  private readonly logger = new Logger(MoviesService.name);

  constructor(
    @InjectRepository(Movie)
    private readonly moviesRepository: Repository<Movie>,
    private readonly swapiClient: SwapiClient,
  ) {}

  async findAll(
    query: Partial<ListMoviesQueryDto>,
  ): Promise<PaginatedMoviesResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy ?? MovieSortField.RELEASE_DATE;
    const order = query.order ?? SortOrder.ASC;

    const qb = this.moviesRepository.createQueryBuilder('movie');

    if (query.search) {
      qb.andWhere(
        "(movie.title ILIKE :search ESCAPE '\\' OR movie.director ILIKE :search ESCAPE '\\' OR movie.producer ILIKE :search ESCAPE '\\')",
        { search: `%${escapeLikePattern(query.search)}%` },
      );
    }

    if (query.director) {
      qb.andWhere("movie.director ILIKE :director ESCAPE '\\'", {
        director: `%${escapeLikePattern(query.director)}%`,
      });
    }

    if (query.episodeId !== undefined) {
      qb.andWhere('movie.episodeId = :episodeId', {
        episodeId: query.episodeId,
      });
    }

    qb.orderBy(SORT_COLUMN_MAP[sortBy], order);
    if (sortBy !== MovieSortField.TITLE) {
      qb.addOrderBy('movie.title', 'ASC');
    }
    qb.addOrderBy('movie.id', 'ASC').skip(skip).take(limit);

    const [movies, total] = await qb.getManyAndCount();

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
    try {
      const saved = await this.moviesRepository.save(entity);
      this.logger.log('Movie created', { movieId: saved.id });
      return MovieResponseDto.fromEntity(saved);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(
          'A movie with this title and release date already exists',
        );
      }
      throw error;
    }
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

    let result;
    try {
      result = await this.moviesRepository.update({ id }, updates);
    } catch (error) {
      if (isPgUniqueViolation(error)) {
        throw new ConflictException(
          'A movie with this title and release date already exists',
        );
      }
      throw error;
    }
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
    const uniqueFilms = [
      ...new Map(films.map((film) => [film.swapiUid, film])).values(),
    ];

    if (uniqueFilms.length > 0) {
      await this.linkManualDuplicatesBeforeSync(uniqueFilms);
      try {
        await this.moviesRepository.upsert(uniqueFilms, ['swapiUid']);
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new ConflictException(
            'A SWAPI film conflicts with an existing movie title and release date',
          );
        }
        throw error;
      }
    }

    this.logger.log('SWAPI sync completed', { synced: uniqueFilms.length });

    return {
      synced: uniqueFilms.length,
      syncedAt: new Date().toISOString(),
    };
  }

  private async linkManualDuplicatesBeforeSync(
    films: SwapiMoviePayload[],
  ): Promise<void> {
    const releaseDates = [...new Set(films.map((film) => film.releaseDate))];
    const manualMovies = await this.moviesRepository.find({
      where: {
        swapiUid: IsNull(),
        releaseDate: In(releaseDates),
      },
    });
    if (manualMovies.length === 0) return;

    const filmByKey = new Map(
      films.map((film) => [
        `${film.title.trim().toLowerCase()}|${film.releaseDate}`,
        film,
      ]),
    );

    for (const manual of manualMovies) {
      const key = `${manual.title.trim().toLowerCase()}|${manual.releaseDate}`;
      const match = filmByKey.get(key);
      if (!match) continue;

      try {
        await this.moviesRepository.update(
          { id: manual.id },
          { swapiUid: match.swapiUid },
        );
      } catch (error) {
        if (!isPgUniqueViolation(error)) {
          throw error;
        }
      }
    }
  }
}
