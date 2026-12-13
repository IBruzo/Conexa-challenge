import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const MAX_PG_INT = 2_147_483_647;

export enum MovieSortField {
  RELEASE_DATE = 'releaseDate',
  TITLE = 'title',
  EPISODE_ID = 'episodeId',
  CREATED_AT = 'createdAt',
}

export enum SortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

function normalizeOptionalQueryString({
  value,
}: {
  value: unknown;
}): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export class ListMoviesQueryDto {
  @ApiPropertyOptional({
    type: 'integer',
    description: '1-based page number (max 10000)',
    default: 1,
    minimum: 1,
    maximum: 10000,
    example: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page must be an integer' })
  @Min(1, { message: 'page must be at least 1' })
  @Max(10_000, { message: 'page must not exceed 10000' })
  page: number = 1;

  @ApiPropertyOptional({
    type: 'integer',
    description: 'Number of movies per page (max 100)',
    default: 20,
    minimum: 1,
    maximum: 100,
    example: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit must be an integer' })
  @Min(1, { message: 'limit must be at least 1' })
  @Max(100, { message: 'limit must not exceed 100' })
  limit: number = 20;

  @ApiPropertyOptional({
    description:
      'Case-insensitive partial search across title, director, and producer',
    maxLength: 100,
    example: 'Hope',
  })
  @IsOptional()
  @Transform(normalizeOptionalQueryString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: 'Case-insensitive partial filter by director name',
    maxLength: 100,
    example: 'George Lucas',
  })
  @IsOptional()
  @Transform(normalizeOptionalQueryString)
  @IsString()
  @MaxLength(100)
  director?: string;

  @ApiPropertyOptional({
    type: 'integer',
    description: 'Exact filter by episode number',
    minimum: 1,
    maximum: MAX_PG_INT,
    example: 4,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'episodeId must be an integer' })
  @Min(1)
  @Max(MAX_PG_INT)
  episodeId?: number;

  @ApiPropertyOptional({
    enum: MovieSortField,
    default: MovieSortField.RELEASE_DATE,
    description: 'Field to sort movies by',
  })
  @IsOptional()
  @IsEnum(MovieSortField)
  sortBy: MovieSortField = MovieSortField.RELEASE_DATE;

  @ApiPropertyOptional({
    enum: SortOrder,
    default: SortOrder.ASC,
    description: 'Sort direction (ASC or DESC, case-insensitive)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsEnum(SortOrder)
  order: SortOrder = SortOrder.ASC;
}
