import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateMovieDto {
  @ApiProperty({ example: 'Rogue One: A Star Wars Story' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({ example: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  episodeId?: number;

  @ApiPropertyOptional({ example: 'A rebellion built on hope...' })
  @IsOptional()
  @IsString()
  openingCrawl?: string;

  @ApiProperty({ example: 'Gareth Edwards' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  director: string;

  @ApiProperty({ example: 'Kathleen Kennedy' })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  producer: string;

  @ApiProperty({ example: '2016-12-16', description: 'ISO 8601 date (YYYY-MM-DD)' })
  @IsDateString()
  releaseDate: string;

  @ApiPropertyOptional({ example: 'https://www.swapi.tech/api/films/99' })
  @IsOptional()
  @IsUrl()
  @MaxLength(512)
  swapiUrl?: string;
}
