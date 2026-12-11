import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { CreateMovieDto } from './dto/create-movie.dto.js';
import { UpdateMovieDto } from './dto/update-movie.dto.js';
import type { Movie } from './entities/movie.entity.js';
import { MoviesService, type SyncMoviesResult } from './movies.service.js';
import { MoviePolicy } from './policies/movie.policy.js';

@ApiTags('Movies')
@Controller('movies')
export class MoviesController {
  constructor(private readonly moviesService: MoviesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List all movies (public)' })
  @ApiOkResponse({ description: 'List of movies' })
  findAll(): Promise<Movie[]> {
    return this.moviesService.findAll();
  }

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  @Can(MoviePolicy, 'manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Synchronize movies from swapi.tech (ADMIN only)' })
  @ApiOkResponse({ description: 'Sync completed idempotently' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  sync(): Promise<SyncMoviesResult> {
    return this.moviesService.syncFromSwapi();
  }

  @Get(':id')
  @Can(MoviePolicy, 'viewDetail')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get details of a specific movie (REGULAR only)' })
  @ApiOkResponse({ description: 'Movie details' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires REGULAR role' })
  @ApiNotFoundResponse({ description: 'Movie not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<Movie> {
    return this.moviesService.findOne(id);
  }

  @Post()
  @Can(MoviePolicy, 'manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new movie (ADMIN only)' })
  @ApiCreatedResponse({ description: 'Movie created' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  create(@Body() dto: CreateMovieDto): Promise<Movie> {
    return this.moviesService.create(dto);
  }

  @Patch(':id')
  @Can(MoviePolicy, 'manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update an existing movie (ADMIN only)' })
  @ApiOkResponse({ description: 'Movie updated' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  @ApiNotFoundResponse({ description: 'Movie not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMovieDto,
  ): Promise<Movie> {
    return this.moviesService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(MoviePolicy, 'manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a movie (ADMIN only)' })
  @ApiNoContentResponse({ description: 'Movie deleted' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  @ApiNotFoundResponse({ description: 'Movie not found' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.moviesService.remove(id);
  }
}
