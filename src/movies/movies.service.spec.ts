import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import type { SwapiClient } from '../swapi/swapi.client.js';
import { MovieSortField, SortOrder } from './dto/list-movies-query.dto.js';
import type { Movie } from './entities/movie.entity.js';
import { MoviesService } from './movies.service.js';

const makeMovie = (overrides: Partial<Movie> = {}): Movie => ({
  id: '00000000-0000-0000-0000-000000000001',
  swapiUid: '1',
  title: 'A New Hope',
  episodeId: 4,
  openingCrawl: 'It is a period of civil war...',
  director: 'George Lucas',
  producer: 'Gary Kurtz, Rick McCallum',
  releaseDate: '1977-05-25',
  swapiUrl: 'https://www.swapi.tech/api/films/1',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

describe('MoviesService', () => {
  const createService = () => {
    const qbMocks = {
      andWhere: vi.fn(),
      orderBy: vi.fn(),
      addOrderBy: vi.fn(),
      skip: vi.fn(),
      take: vi.fn(),
      getManyAndCount: vi.fn(),
    };
    qbMocks.andWhere.mockReturnValue(qbMocks);
    qbMocks.orderBy.mockReturnValue(qbMocks);
    qbMocks.addOrderBy.mockReturnValue(qbMocks);
    qbMocks.skip.mockReturnValue(qbMocks);
    qbMocks.take.mockReturnValue(qbMocks);

    const mocks = {
      createQueryBuilder: vi.fn().mockReturnValue(qbMocks),
      findOne: vi.fn(),
      create: vi.fn((input: unknown) => input),
      save: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      upsert: vi.fn(),
      fetchFilms: vi.fn(),
      qb: qbMocks,
    };

    const repo = {
      createQueryBuilder: mocks.createQueryBuilder,
      findOne: mocks.findOne,
      create: mocks.create,
      save: mocks.save,
      update: mocks.update,
      delete: mocks.delete,
      upsert: mocks.upsert,
    } as unknown as Repository<Movie>;

    const swapiClient = {
      fetchFilms: mocks.fetchFilms,
    } as unknown as SwapiClient;

    return {
      service: new MoviesService(repo, swapiClient),
      mocks,
    };
  };

  it('paginates movies and applies default releaseDate ASC sorting', async () => {
    const { service, mocks } = createService();
    const movie = makeMovie();
    mocks.qb.getManyAndCount.mockResolvedValue([[movie], 5]);

    const result = await service.findAll({ page: 2, limit: 2 });

    expect(mocks.createQueryBuilder).toHaveBeenCalledWith('movie');
    expect(mocks.qb.andWhere).not.toHaveBeenCalled();
    expect(mocks.qb.orderBy).toHaveBeenCalledWith('movie.releaseDate', 'ASC');
    expect(mocks.qb.addOrderBy).toHaveBeenCalledWith('movie.title', 'ASC');
    expect(mocks.qb.addOrderBy).toHaveBeenCalledWith('movie.id', 'ASC');
    expect(mocks.qb.skip).toHaveBeenCalledWith(2);
    expect(mocks.qb.take).toHaveBeenCalledWith(2);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].title).toBe('A New Hope');
    expect(result.meta).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      totalPages: 3,
    });
  });

  it('applies escaped LIKE filters, episodeId filter, and custom sort order', async () => {
    const { service, mocks } = createService();
    mocks.qb.getManyAndCount.mockResolvedValue([[makeMovie()], 1]);

    await service.findAll({
      page: 1,
      limit: 10,
      search: '100%_hope\\test',
      director: 'Geo_rge',
      episodeId: 4,
      sortBy: MovieSortField.TITLE,
      order: SortOrder.DESC,
    });

    expect(mocks.qb.andWhere).toHaveBeenNthCalledWith(
      1,
      "(movie.title ILIKE :search ESCAPE '\\' OR movie.director ILIKE :search ESCAPE '\\' OR movie.producer ILIKE :search ESCAPE '\\')",
      { search: '%100\\%\\_hope\\\\test%' },
    );
    expect(mocks.qb.andWhere).toHaveBeenNthCalledWith(
      2,
      "movie.director ILIKE :director ESCAPE '\\'",
      { director: '%Geo\\_rge%' },
    );
    expect(mocks.qb.andWhere).toHaveBeenNthCalledWith(
      3,
      'movie.episodeId = :episodeId',
      { episodeId: 4 },
    );
    expect(mocks.qb.orderBy).toHaveBeenCalledWith('movie.title', 'DESC');
    expect(mocks.qb.addOrderBy).toHaveBeenCalledTimes(1);
    expect(mocks.qb.addOrderBy).toHaveBeenCalledWith('movie.id', 'ASC');
  });

  it('returns totalPages 0 when no movies exist', async () => {
    const { service, mocks } = createService();
    mocks.qb.getManyAndCount.mockResolvedValue([[], 0]);

    const result = await service.findAll({ page: 1, limit: 20 });

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
    });
  });

  it('throws NotFoundException with descriptive message when findOne misses', async () => {
    const { service, mocks } = createService();
    mocks.findOne.mockResolvedValue(null);

    await expect(service.findOne('missing-id')).rejects.toThrow(
      new NotFoundException('Movie with id "missing-id" does not exist'),
    );
  });

  it('throws BadRequestException when update payload is empty', async () => {
    const { service, mocks } = createService();

    await expect(service.update('some-id', {})).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.update('some-id', { title: undefined }),
    ).rejects.toThrow(/Update payload cannot be empty/);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when update affects 0 rows', async () => {
    const { service, mocks } = createService();
    mocks.update.mockResolvedValue({
      affected: 0,
      raw: [],
      generatedMaps: [],
    });

    await expect(
      service.update('missing-id', { title: 'Updated' }),
    ).rejects.toThrow(
      new NotFoundException('Movie with id "missing-id" does not exist'),
    );
  });

  it('upserts films idempotently by swapiUid during syncFromSwapi', async () => {
    const { service, mocks } = createService();
    const films = [
      {
        swapiUid: '1',
        title: 'A New Hope',
        episodeId: 4,
        openingCrawl: 'It is a period of civil war...',
        director: 'George Lucas',
        producer: 'Gary Kurtz, Rick McCallum',
        releaseDate: '1977-05-25',
        swapiUrl: 'https://www.swapi.tech/api/films/1',
      },
    ];
    mocks.fetchFilms.mockResolvedValue(films);

    const result = await service.syncFromSwapi();

    expect(mocks.upsert).toHaveBeenCalledWith(films, ['swapiUid']);
    expect(result.synced).toBe(1);
    expect(result.syncedAt).toBeTruthy();
  });

  it('skips upsert when SWAPI returns no films', async () => {
    const { service, mocks } = createService();
    mocks.fetchFilms.mockResolvedValue([]);

    const result = await service.syncFromSwapi();

    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(result.synced).toBe(0);
    expect(result.syncedAt).toBeTruthy();
  });

  it('creates a movie with nullable optional fields and swapiUid forced to null', async () => {
    const { service, mocks } = createService();
    const saved = makeMovie({
      swapiUid: null,
      title: 'Rogue One',
      episodeId: null,
      openingCrawl: null,
      director: 'Gareth Edwards',
      producer: 'Kathleen Kennedy',
      releaseDate: '2016-12-16',
      swapiUrl: null,
    });
    mocks.save.mockResolvedValue(saved);

    const result = await service.create({
      title: 'Rogue One',
      director: 'Gareth Edwards',
      producer: 'Kathleen Kennedy',
      releaseDate: '2016-12-16',
    });

    expect(mocks.create).toHaveBeenCalledWith({
      title: 'Rogue One',
      episodeId: null,
      openingCrawl: null,
      director: 'Gareth Edwards',
      producer: 'Kathleen Kennedy',
      releaseDate: '2016-12-16',
      swapiUrl: null,
      swapiUid: null,
    });
    expect(result.title).toBe('Rogue One');
    expect(result.swapiUid).toBeNull();
  });

  it('updates provided fields and returns the refreshed movie', async () => {
    const { service, mocks } = createService();
    const updated = makeMovie({ title: 'Star Wars: A New Hope' });
    mocks.update.mockResolvedValue({ affected: 1, raw: [], generatedMaps: [] });
    mocks.findOne.mockResolvedValue(updated);

    const result = await service.update(updated.id, {
      title: 'Star Wars: A New Hope',
    });

    expect(mocks.update).toHaveBeenCalledWith(
      { id: updated.id },
      { title: 'Star Wars: A New Hope' },
    );
    expect(result.title).toBe('Star Wars: A New Hope');
  });

  it('deletes an existing movie and throws NotFoundException when missing', async () => {
    const { service, mocks } = createService();
    mocks.delete
      .mockResolvedValueOnce({ affected: 1, raw: [] })
      .mockResolvedValueOnce({ affected: 0, raw: [] });

    await expect(service.remove('existing-id')).resolves.toBeUndefined();
    expect(mocks.delete).toHaveBeenCalledWith({ id: 'existing-id' });

    await expect(service.remove('missing-id')).rejects.toThrow(
      new NotFoundException('Movie with id "missing-id" does not exist'),
    );
  });
});
