import { describe, expect, it } from 'vitest';
import { UserRole } from '../../users/enums/user-role.enum.js';
import type { PublicUser } from '../../users/users.service.js';
import { MoviePolicy } from './movie.policy.js';

const makeUser = (role: UserRole): PublicUser => ({
  id: '00000000-0000-0000-0000-000000000001',
  email: `${role.toLowerCase()}@conexa.local`,
  name: role,
  role,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('MoviePolicy', () => {
  const policy = new MoviePolicy();

  it('allows only REGULAR users to view movie details', () => {
    expect(policy.viewDetail(makeUser(UserRole.REGULAR))).toBe(true);
    expect(policy.viewDetail(makeUser(UserRole.ADMIN))).toBe(false);
    expect(policy.viewDetail(null)).toBe(false);
  });

  it('allows only ADMIN users to manage and sync movies', () => {
    expect(policy.manage(makeUser(UserRole.ADMIN))).toBe(true);
    expect(policy.manage(makeUser(UserRole.REGULAR))).toBe(false);
    expect(policy.manage(null)).toBe(false);
  });
});
