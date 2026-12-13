import { Policy } from '@nestjs/authorization';
import { UserRole } from '../../users/enums/user-role.enum.js';
import type { PublicUser } from '../../users/users.service.js';

@Policy()
export class MoviePolicy {
  // Admins are deliberately excluded from movie details (403).
  viewDetail(user: PublicUser | null): boolean {
    return user?.role === UserRole.REGULAR;
  }

  manage(user: PublicUser | null): boolean {
    return user?.role === UserRole.ADMIN;
  }
}
