import type { AuthenticationRegistry, JwtClaims } from '@nestjs/authentication';
import { describe, expect, it, vi } from 'vitest';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { PublicUser, UsersService } from '../users/users.service.js';
import { JwtAuthProvider } from './jwt-auth.provider.js';

const VALID_UUID = 'a1b2c3d4-e5f6-4789-abcd-ef0123456789';

const makePublicUser = (): PublicUser => ({
  id: VALID_UUID,
  email: 'leia@rebellion.org',
  name: 'Leia Organa',
  role: UserRole.REGULAR,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
});

describe('JwtAuthProvider', () => {
  const createProvider = () => {
    const findById = vi.fn();
    const registerProvider = vi.fn();

    const usersService = { findById } as unknown as UsersService;
    const registry = {
      registerProvider,
    } as unknown as AuthenticationRegistry;

    return {
      provider: new JwtAuthProvider(usersService, registry),
      mocks: { findById, registerProvider },
    };
  };

  it('registers itself with priority order 0 on construction', () => {
    const { provider, mocks } = createProvider();

    expect(mocks.registerProvider).toHaveBeenCalledWith(provider, { order: 0 });
  });

  it('returns null without querying the database when sub is missing or not a UUID', () => {
    const { provider, mocks } = createProvider();

    expect(provider.validate({} as JwtClaims)).toBeNull();
    expect(provider.validate({ sub: '' } as JwtClaims)).toBeNull();
    expect(provider.validate({ sub: 'not-a-uuid' } as JwtClaims)).toBeNull();
    expect(mocks.findById).not.toHaveBeenCalled();
  });

  it('loads and returns the user for a valid UUID subject', async () => {
    const { provider, mocks } = createProvider();
    const user = makePublicUser();
    mocks.findById.mockResolvedValue(user);

    const result = await provider.validate({ sub: VALID_UUID } as JwtClaims);

    expect(mocks.findById).toHaveBeenCalledWith(VALID_UUID);
    expect(result).toEqual(user);
  });

  it('returns null when the user referenced by sub no longer exists', async () => {
    const { provider, mocks } = createProvider();
    mocks.findById.mockResolvedValue(null);

    const result = await provider.validate({ sub: VALID_UUID } as JwtClaims);

    expect(mocks.findById).toHaveBeenCalledWith(VALID_UUID);
    expect(result).toBeNull();
  });
});
