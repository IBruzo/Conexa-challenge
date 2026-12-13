import { UnauthorizedException } from '@nestjs/common';
import type { PasswordHasher, TokenService } from '@nestjs/authentication';
import { describe, expect, it, vi } from 'vitest';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { PublicUser, UsersService } from '../users/users.service.js';
import { AuthService } from './auth.service.js';

const makePublicUser = (overrides: Partial<PublicUser> = {}): PublicUser => ({
  id: '00000000-0000-0000-0000-000000000010',
  email: 'luke@rebellion.org',
  name: 'Luke Skywalker',
  role: UserRole.REGULAR,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  ...overrides,
});

describe('AuthService', () => {
  const createService = () => {
    const mocks = {
      createRegularUser: vi.fn(),
      findCredentialsByEmail: vi.fn(),
      updatePasswordHash: vi.fn(),
      hash: vi.fn(),
      verify: vi.fn(),
      needsRehash: vi.fn(),
      issue: vi.fn(),
    };

    const usersService = {
      createRegularUser: mocks.createRegularUser,
      findCredentialsByEmail: mocks.findCredentialsByEmail,
      updatePasswordHash: mocks.updatePasswordHash,
    } as unknown as UsersService;

    const passwordHasher = {
      hash: mocks.hash,
      verify: mocks.verify,
      needsRehash: mocks.needsRehash,
    } as unknown as PasswordHasher;

    const tokenService = {
      issue: mocks.issue,
    } as unknown as TokenService;

    return {
      service: new AuthService(usersService, passwordHasher, tokenService),
      mocks,
    };
  };

  it('hashes password, creates a REGULAR user, and issues a JWT on signup', async () => {
    const { service, mocks } = createService();
    const user = makePublicUser();
    mocks.hash.mockResolvedValue('hashed-secret');
    mocks.createRegularUser.mockResolvedValue(user);
    mocks.issue.mockResolvedValue({
      accessToken: 'jwt-token',
      expiresIn: 900,
    });

    const result = await service.signup({
      email: 'luke@rebellion.org',
      name: 'Luke Skywalker',
      password: 'MayTheForce2026!',
    });

    expect(mocks.hash).toHaveBeenCalledWith('MayTheForce2026!');
    expect(mocks.createRegularUser).toHaveBeenCalledWith({
      email: 'luke@rebellion.org',
      name: 'Luke Skywalker',
      passwordHash: 'hashed-secret',
    });
    expect(mocks.issue).toHaveBeenCalledWith(user.id, { method: 'password' });
    expect(result).toEqual({
      accessToken: 'jwt-token',
      expiresIn: 900,
      user: expect.objectContaining({
        id: user.id,
        email: user.email,
        name: user.name,
        role: UserRole.REGULAR,
      }),
    });
  });

  it('authenticates valid credentials without rehashing when hash is current', async () => {
    const { service, mocks } = createService();
    const user = makePublicUser();
    mocks.findCredentialsByEmail.mockResolvedValue({
      user,
      passwordHash: 'current-hash',
    });
    mocks.verify.mockResolvedValue(true);
    mocks.needsRehash.mockReturnValue(false);
    mocks.issue.mockResolvedValue({
      accessToken: 'login-jwt',
      expiresIn: 900,
    });

    const result = await service.login({
      email: 'luke@rebellion.org',
      password: 'MayTheForce2026!',
    });

    expect(mocks.verify).toHaveBeenCalledWith(
      'MayTheForce2026!',
      'current-hash',
    );
    expect(mocks.updatePasswordHash).not.toHaveBeenCalled();
    expect(mocks.issue).toHaveBeenCalledWith(user.id, { method: 'password' });
    expect(result.accessToken).toBe('login-jwt');
    expect(result.user.id).toBe(user.id);
  });

  it('transparently upgrades password hash on login when needsRehash is true', async () => {
    const { service, mocks } = createService();
    const user = makePublicUser();
    mocks.findCredentialsByEmail.mockResolvedValue({
      user,
      passwordHash: 'legacy-hash',
    });
    mocks.verify.mockResolvedValue(true);
    mocks.needsRehash.mockReturnValue(true);
    mocks.hash.mockResolvedValue('upgraded-hash');
    mocks.issue.mockResolvedValue({
      accessToken: 'login-jwt',
      expiresIn: 900,
    });

    await service.login({
      email: 'luke@rebellion.org',
      password: 'MayTheForce2026!',
    });

    expect(mocks.hash).toHaveBeenCalledWith('MayTheForce2026!');
    expect(mocks.updatePasswordHash).toHaveBeenCalledWith(
      user.id,
      'upgraded-hash',
    );
  });

  it('performs timing-safe verify and rejects unknown email with UnauthorizedException', async () => {
    const { service, mocks } = createService();
    mocks.findCredentialsByEmail.mockResolvedValue(null);
    mocks.verify.mockResolvedValue(false);

    await expect(
      service.login({
        email: 'nobody@rebellion.org',
        password: 'WrongPassword123!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(mocks.verify).toHaveBeenCalledWith('WrongPassword123!', undefined);
    expect(mocks.issue).not.toHaveBeenCalled();
  });

  it('rejects wrong password with UnauthorizedException and does not issue a token', async () => {
    const { service, mocks } = createService();
    mocks.findCredentialsByEmail.mockResolvedValue({
      user: makePublicUser(),
      passwordHash: 'stored-hash',
    });
    mocks.verify.mockResolvedValue(false);

    await expect(
      service.login({
        email: 'luke@rebellion.org',
        password: 'WrongPassword123!',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(mocks.issue).not.toHaveBeenCalled();
    expect(mocks.updatePasswordHash).not.toHaveBeenCalled();
  });
});
