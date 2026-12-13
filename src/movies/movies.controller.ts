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
  Query,
} from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '@nestjs/throttler';
import { CreateMovieDto } from './dto/create-movie.dto.js';
import { ListMoviesQueryDto } from './dto/list-movies-query.dto.js';
import {
  MovieResponseDto,
  PaginatedMoviesResponseDto,
  SyncMoviesResponseDto,
} from './dto/movie-response.dto.js';
import { UpdateMovieDto } from './dto/update-movie.dto.js';
import { MoviesService } from './movies.service.js';
import { MoviePolicy } from './policies/movie.policy.js';

@ApiTags('Movies')
@Controller('movies')
export class MoviesController {
  constructor(private readonly moviesService: MoviesService) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'List movies with pagination, filtering, and sorting (public)',
  })
  @ApiOkResponse({
    description: 'Paginated list of movies',
    type: PaginatedMoviesResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  findAll(
    @Query() query: ListMoviesQueryDto,
  ): Promise<PaginatedMoviesResponseDto> {
    return this.moviesService.findAll(query);
  }

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  @Can(MoviePolicy, 'manage')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Synchronize movies from swapi.tech (ADMIN only)' })
  @ApiOkResponse({
    description: 'Sync completed idempotently',
    type: SyncMoviesResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  @ApiTooManyRequestsResponse({ description: 'Sync rate limit exceeded' })
  @ApiBadGatewayResponse({
    description: 'Star Wars API unreachable or returned an invalid response',
  })
  @ApiServiceUnavailableResponse({
    description: 'Star Wars API rate limit exceeded',
  })
  sync(): Promise<SyncMoviesResponseDto> {
    return this.moviesService.syncFromSwapi();
  }

  @Get(':id')
  @Can(MoviePolicy, 'viewDetail')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', type: String, format: 'uuid', description: 'Movie UUID' })
  @ApiOperation({ summary: 'Get details of a specific movie (REGULAR only)' })
  @ApiOkResponse({
    description: 'Movie details',
    type: MovieResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid movie UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires REGULAR role' })
  @ApiNotFoundResponse({ description: 'Movie does not exist' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<MovieResponseDto> {
    return this.moviesService.findOne(id);
  }

  @Post()
  @Can(MoviePolicy, 'manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new movie (ADMIN only)' })
  @ApiCreatedResponse({
    description: 'Movie created',
    type: MovieResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid movie payload' })
  @ApiConflictResponse({
    description: 'A movie with this title and release date already exists',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  create(@Body() dto: CreateMovieDto): Promise<MovieResponseDto> {
    return this.moviesService.create(dto);
  }

  @Patch(':id')
  @Can(MoviePolicy, 'manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', type: String, format: 'uuid', description: 'Movie UUID' })
  @ApiOperation({ summary: 'Update an existing movie (ADMIN only)' })
  @ApiOkResponse({
    description: 'Movie updated',
    type: MovieResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid movie UUID, empty update payload, or invalid field values',
  })
  @ApiConflictResponse({
    description: 'A movie with this title and release date already exists',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  @ApiNotFoundResponse({ description: 'Movie does not exist' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMovieDto,
  ): Promise<MovieResponseDto> {
    return this.moviesService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Can(MoviePolicy, 'manage')
  @ApiBearerAuth()
  @ApiParam({ name: 'id', type: String, format: 'uuid', description: 'Movie UUID' })
  @ApiOperation({ summary: 'Delete a movie (ADMIN only)' })
  @ApiNoContentResponse({ description: 'Movie deleted' })
  @ApiBadRequestResponse({ description: 'Invalid movie UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Requires ADMIN role' })
  @ApiNotFoundResponse({ description: 'Movie does not exist' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.moviesService.remove(id);
  }
}
