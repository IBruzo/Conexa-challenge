import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import type { SwapiClient } from '../swapi/swapi.client.js';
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
    const mocks = {
      findAndCount: vi.fn(),
      findOne: vi.fn(),
      create: vi.fn((input: unknown) => input),
      save: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      upsert: vi.fn(),
      fetchFilms: vi.fn(),
    };

    const repo = {
      findAndCount: mocks.findAndCount,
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

  it('paginates movies and computes totalPages', async () => {
    const { service, mocks } = createService();
    const movie = makeMovie();
    mocks.findAndCount.mockResolvedValue([[movie], 5]);

    const result = await service.findAll({ page: 2, limit: 2 });

    expect(mocks.findAndCount).toHaveBeenCalledWith({
      order: { releaseDate: 'ASC', title: 'ASC' },
      skip: 2,
      take: 2,
    });
    expect(result.data).toHaveLength(1);
    expect(result.data[0].title).toBe('A New Hope');
    expect(result.meta).toEqual({
      page: 2,
      limit: 2,
      total: 5,
      totalPages: 3,
    });
  });

  it('returns totalPages 0 when no movies exist', async () => {
    const { service, mocks } = createService();
    mocks.findAndCount.mockResolvedValue([[], 0]);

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
});
