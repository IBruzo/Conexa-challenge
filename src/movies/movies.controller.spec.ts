import { describe, expect, it, vi } from 'vitest';
import { MovieSortField, SortOrder } from './dto/list-movies-query.dto.js';
import { MoviesController } from './movies.controller.js';
import type { MoviesService } from './movies.service.js';

describe('MoviesController', () => {
  const createController = () => {
    const mocks = {
      findAll: vi.fn(),
      syncFromSwapi: vi.fn(),
      findOne: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    };
    const moviesService = mocks as unknown as MoviesService;
    return {
      controller: new MoviesController(moviesService),
      mocks,
    };
  };

  it('delegates all CRUD and sync endpoints to MoviesService', async () => {
    const { controller, mocks } = createController();
    const movieId = '00000000-0000-0000-0000-000000000001';

    mocks.findAll.mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    mocks.syncFromSwapi.mockResolvedValue({ synced: 6, syncedAt: '2026-01-01T00:00:00.000Z' });
    mocks.findOne.mockResolvedValue({ id: movieId, title: 'A New Hope' });
    mocks.create.mockResolvedValue({ id: movieId, title: 'Rogue One' });
    mocks.update.mockResolvedValue({ id: movieId, title: 'Rogue One (Updated)' });
    mocks.remove.mockResolvedValue(undefined);

    const query = {
      page: 1,
      limit: 20,
      sortBy: MovieSortField.RELEASE_DATE,
      order: SortOrder.ASC,
    };
    await expect(controller.findAll(query)).resolves.toMatchObject({ data: [] });
    expect(mocks.findAll).toHaveBeenCalledWith(query);

    await expect(controller.sync()).resolves.toMatchObject({ synced: 6 });
    expect(mocks.syncFromSwapi).toHaveBeenCalledTimes(1);

    await expect(controller.findOne(movieId)).resolves.toMatchObject({ id: movieId });
    expect(mocks.findOne).toHaveBeenCalledWith(movieId);

    const createDto = {
      title: 'Rogue One',
      director: 'Gareth Edwards',
      producer: 'Kathleen Kennedy',
      releaseDate: '2016-12-16',
    };
    await expect(controller.create(createDto)).resolves.toMatchObject({ title: 'Rogue One' });
    expect(mocks.create).toHaveBeenCalledWith(createDto);

    const updateDto = { title: 'Rogue One (Updated)' };
    await expect(controller.update(movieId, updateDto)).resolves.toMatchObject({
      title: 'Rogue One (Updated)',
    });
    expect(mocks.update).toHaveBeenCalledWith(movieId, updateDto);

    await expect(controller.remove(movieId)).resolves.toBeUndefined();
    expect(mocks.remove).toHaveBeenCalledWith(movieId);
  });
});
