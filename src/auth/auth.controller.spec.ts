import { describe, expect, it, vi } from 'vitest';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { PublicUser } from '../users/users.service.js';
import { AuthController } from './auth.controller.js';
import type { AuthService } from './auth.service.js';

describe('AuthController', () => {
  const createController = () => {
    const mocks = {
      signup: vi.fn(),
      login: vi.fn(),
    };
    const authService = mocks as unknown as AuthService;
    return {
      controller: new AuthController(authService),
      mocks,
    };
  };

  it('delegates signup to AuthService', async () => {
    const { controller, mocks } = createController();
    const dto = {
      email: 'luke@rebellion.org',
      name: 'Luke Skywalker',
      password: 'MayTheForce2026!',
    };
    const expected = { accessToken: 'tok', expiresIn: 900, user: {} };
    mocks.signup.mockResolvedValue(expected);

    const result = await controller.signup(dto);

    expect(mocks.signup).toHaveBeenCalledWith(dto);
    expect(result).toBe(expected);
  });

  it('delegates login to AuthService', async () => {
    const { controller, mocks } = createController();
    const dto = {
      email: 'luke@rebellion.org',
      password: 'MayTheForce2026!',
    };
    const expected = { accessToken: 'tok', expiresIn: 900, user: {} };
    mocks.login.mockResolvedValue(expected);

    const result = await controller.login(dto);

    expect(mocks.login).toHaveBeenCalledWith(dto);
    expect(result).toBe(expected);
  });

  it('maps the authenticated user to UserResponseDto on me()', () => {
    const { controller } = createController();
    const user: PublicUser = {
      id: '00000000-0000-0000-0000-000000000001',
      email: 'admin@conexa.local',
      name: 'Admin User',
      role: UserRole.ADMIN,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };

    const result = controller.me(user);

    expect(result).toBeInstanceOf(UserResponseDto);
    expect(result).toEqual({
      id: user.id,
      email: user.email,
      name: user.name,
      role: UserRole.ADMIN,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  });
});
