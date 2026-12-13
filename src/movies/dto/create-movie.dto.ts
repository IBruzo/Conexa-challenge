import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const MAX_PG_INT = 2_147_483_647;

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateMovieDto {
  @ApiProperty({ example: 'Rogue One: A Star Wars Story' })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: MAX_PG_INT,
    example: 4,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_PG_INT)
  episodeId?: number;

  @ApiPropertyOptional({ example: 'A rebellion built on hope...' })
  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  openingCrawl?: string;

  @ApiProperty({ example: 'Gareth Edwards' })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  director: string;

  @ApiProperty({ example: 'Kathleen Kennedy' })
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  producer: string;

  @ApiProperty({
    format: 'date',
    example: '2016-12-16',
    description: 'ISO 8601 date (YYYY-MM-DD)',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'releaseDate must be a YYYY-MM-DD date string',
  })
  @IsDateString({ strict: true })
  releaseDate: string;

  @ApiPropertyOptional({
    format: 'uri',
    example: 'https://www.swapi.tech/api/films/99',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(512)
  swapiUrl?: string;
}
