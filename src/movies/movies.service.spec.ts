import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import type { SwapiClient } from '../swapi/swapi.client.js';
import type { Movie } from './entities/movie.entity.js';
import { MoviesService } from './movies.service.js';

describe('MoviesService', () => {
  const createService = () => {
    const mocks = {
      find: vi.fn(),
      findOne: vi.fn(),
      create: vi.fn((input: unknown) => input),
      save: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      upsert: vi.fn(),
      fetchFilms: vi.fn(),
    };

    const repo = {
      find: mocks.find,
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

  it('throws NotFoundException when findOne misses', async () => {
    const { service, mocks } = createService();
    mocks.findOne.mockResolvedValue(null);

    await expect(service.findOne('missing-id')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('throws NotFoundException when update affects 0 rows', async () => {
    const { service, mocks } = createService();
    mocks.update.mockResolvedValue({ affected: 0, raw: [], generatedMaps: [] });

    await expect(
      service.update('missing-id', { title: 'Updated' }),
    ).rejects.toThrow(NotFoundException);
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
