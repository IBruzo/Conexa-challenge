import { Policy } from '@nestjs/authorization';
import { UserRole } from '../../users/enums/user-role.enum.js';
import type { PublicUser } from '../../users/users.service.js';

@Policy()
export class MoviePolicy {
  /**
   * Strict spec: ONLY Regular Users may view movie details (Admins receive 403).
   */
  viewDetail(user: PublicUser | null): boolean {
    return user?.role === UserRole.REGULAR;
  }

  /**
   * Strict spec: ONLY Administrators may create, update, delete, or sync movies.
   */
  manage(user: PublicUser | null): boolean {
    return user?.role === UserRole.ADMIN;
  }
}
