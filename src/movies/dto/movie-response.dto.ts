import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { Movie } from '../entities/movie.entity.js';

export class MovieResponseDto {
  @ApiProperty({ format: 'uuid', example: 'c4e5f6a7-b8c9-4012-9def-0123456789ab' })
  id: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1' })
  swapiUid: string | null;

  @ApiProperty({ example: 'A New Hope' })
  title: string;

  @ApiPropertyOptional({ type: 'integer', nullable: true, example: 4 })
  episodeId: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'It is a period of civil war...',
  })
  openingCrawl: string | null;

  @ApiProperty({ example: 'George Lucas' })
  director: string;

  @ApiProperty({ example: 'Gary Kurtz, Rick McCallum' })
  producer: string;

  @ApiProperty({
    format: 'date',
    example: '1977-05-25',
    description: 'ISO 8601 date (YYYY-MM-DD)',
  })
  releaseDate: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uri',
    nullable: true,
    example: 'https://www.swapi.tech/api/films/1',
  })
  swapiUrl: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;

  static fromEntity(movie: Movie): MovieResponseDto {
    const dto = new MovieResponseDto();
    dto.id = movie.id;
    dto.swapiUid = movie.swapiUid;
    dto.title = movie.title;
    dto.episodeId = movie.episodeId;
    dto.openingCrawl = movie.openingCrawl;
    dto.director = movie.director;
    dto.producer = movie.producer;
    dto.releaseDate = movie.releaseDate;
    dto.swapiUrl = movie.swapiUrl;
    dto.createdAt = movie.createdAt;
    dto.updatedAt = movie.updatedAt;
    return dto;
  }
}

export class PaginationMetaDto {
  @ApiProperty({ type: 'integer', example: 1 })
  page: number;

  @ApiProperty({ type: 'integer', example: 20 })
  limit: number;

  @ApiProperty({ type: 'integer', example: 6 })
  total: number;

  @ApiProperty({ type: 'integer', example: 1 })
  totalPages: number;
}

export class PaginatedMoviesResponseDto {
  @ApiProperty({ type: () => [MovieResponseDto] })
  data: MovieResponseDto[];

  @ApiProperty({ type: () => PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class SyncMoviesResponseDto {
  @ApiProperty({
    type: 'integer',
    description: 'Number of films synchronized from swapi.tech',
    example: 6,
  })
  synced: number;

  @ApiProperty({
    format: 'date-time',
    description: 'UTC ISO timestamp when synchronization finished',
    example: '2026-12-13T13:00:00.000Z',
  })
  syncedAt: string;
}
