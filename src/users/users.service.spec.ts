import { ConflictException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import type { User } from './entities/user.entity.js';
import { UserRole } from './enums/user-role.enum.js';
import { UsersService } from './users.service.js';

const makeUser = (overrides: Partial<User> = {}): User => ({
  id: '00000000-0000-0000-0000-000000000001',
  email: 'luke@rebellion.org',
  name: 'Luke Skywalker',
  passwordHash: 'scrypt$secret-hash',
  role: UserRole.REGULAR,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

describe('UsersService', () => {
  const createService = () => {
    const qbMocks = {
      addSelect: vi.fn(),
      where: vi.fn(),
      getOne: vi.fn(),
    };
    qbMocks.addSelect.mockReturnValue(qbMocks);
    qbMocks.where.mockReturnValue(qbMocks);

    const mocks = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(qbMocks),
      create: vi.fn((input: Partial<User>) => input),
      save: vi.fn(),
      update: vi.fn(),
      qb: qbMocks,
    };

    const repo = {
      findOne: mocks.findOne,
      createQueryBuilder: mocks.createQueryBuilder,
      create: mocks.create,
      save: mocks.save,
      update: mocks.update,
    } as unknown as Repository<User>;

    return {
      service: new UsersService(repo),
      mocks,
    };
  };

  it('normalizes email and name, forces REGULAR role, and strips passwordHash on createRegularUser', async () => {
    const { service, mocks } = createService();
    const saved = makeUser();
    mocks.save.mockResolvedValue(saved);

    const result = await service.createRegularUser({
      email: '  Luke@Rebellion.ORG ',
      name: '  Luke Skywalker  ',
      passwordHash: 'scrypt$secret-hash',
    });

    expect(mocks.create).toHaveBeenCalledWith({
      email: 'luke@rebellion.org',
      name: 'Luke Skywalker',
      passwordHash: 'scrypt$secret-hash',
      role: UserRole.REGULAR,
    });
    expect(result).toEqual({
      id: saved.id,
      email: saved.email,
      name: saved.name,
      role: UserRole.REGULAR,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
    });
    expect('passwordHash' in result).toBe(false);
  });

  it('maps PostgreSQL unique violation (23505) to ConflictException', async () => {
    const { service, mocks } = createService();
    mocks.save.mockRejectedValue(
      new QueryFailedError('INSERT INTO users', [], {
        code: '23505',
      } as unknown as Error),
    );

    await expect(
      service.createRegularUser({
        email: 'luke@rebellion.org',
        name: 'Luke',
        passwordHash: 'hash',
      }),
    ).rejects.toThrow(
      new ConflictException('A user with this email already exists'),
    );
  });

  it('rethrows unexpected database errors unchanged', async () => {
    const { service, mocks } = createService();
    const dbError = new Error('connection reset');
    mocks.save.mockRejectedValue(dbError);

    await expect(
      service.createRegularUser({
        email: 'luke@rebellion.org',
        name: 'Luke',
        passwordHash: 'hash',
      }),
    ).rejects.toThrow(dbError);
  });

  it('normalizes email and explicitly selects passwordHash in findCredentialsByEmail', async () => {
    const { service, mocks } = createService();
    const record = makeUser();
    mocks.qb.getOne.mockResolvedValue(record);

    const result = await service.findCredentialsByEmail('  LUKE@Rebellion.org ');

    expect(mocks.createQueryBuilder).toHaveBeenCalledWith('user');
    expect(mocks.qb.addSelect).toHaveBeenCalledWith('user.passwordHash');
    expect(mocks.qb.where).toHaveBeenCalledWith('user.email = :email', {
      email: 'luke@rebellion.org',
    });
    expect(result).toEqual({
      passwordHash: 'scrypt$secret-hash',
      user: {
        id: record.id,
        email: record.email,
        name: record.name,
        role: UserRole.REGULAR,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      },
    });
  });

  it('returns null from findCredentialsByEmail when user does not exist', async () => {
    const { service, mocks } = createService();
    mocks.qb.getOne.mockResolvedValue(null);

    await expect(
      service.findCredentialsByEmail('missing@rebellion.org'),
    ).resolves.toBeNull();
  });

  it('delegates findById and updatePasswordHash to the repository', async () => {
    const { service, mocks } = createService();
    const publicUser = makeUser();
    mocks.findOne.mockResolvedValue(publicUser);
    mocks.update.mockResolvedValue({ affected: 1 });

    await expect(service.findById(publicUser.id)).resolves.toBe(publicUser);
    expect(mocks.findOne).toHaveBeenCalledWith({ where: { id: publicUser.id } });

    await service.updatePasswordHash(publicUser.id, 'new-hash');
    expect(mocks.update).toHaveBeenCalledWith(
      { id: publicUser.id },
      { passwordHash: 'new-hash' },
    );
  });
});
