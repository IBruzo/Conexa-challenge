import 'reflect-metadata';
import { PasswordHasher } from '@nestjs/authentication';
import { User } from '../users/entities/user.entity.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import { AppDataSource } from './data-source.js';

const DEFAULT_ADMIN_PASSWORD = 'Admin1234!';

async function seedAdmin(): Promise<void> {
  const adminEmail = (process.env.ADMIN_EMAIL?.trim() || 'admin@conexa.local')
    .toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_NAME?.trim() || 'Admin User';

  if (process.env.NODE_ENV === 'production') {
    if (adminPassword === DEFAULT_ADMIN_PASSWORD) {
      throw new Error(
        'Set a non-default ADMIN_PASSWORD before seeding production.',
      );
    }
    if (adminPassword.trim().length < 8) {
      throw new Error(
        'ADMIN_PASSWORD must be at least 8 characters in production.',
      );
    }
  }

  await AppDataSource.initialize();
  try {
    const usersRepo = AppDataSource.getRepository(User);
    const existing = await usersRepo.findOne({ where: { email: adminEmail } });

    if (existing) {
      if (existing.role !== UserRole.ADMIN) {
        await usersRepo.update({ id: existing.id }, { role: UserRole.ADMIN });
        console.log(`Promoted existing user ${adminEmail} to ADMIN.`);
      } else {
        console.log(`Admin user ${adminEmail} already exists.`);
      }
      return;
    }

    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(adminPassword);

    await usersRepo.save(
      usersRepo.create({
        email: adminEmail,
        name: adminName,
        passwordHash,
        role: UserRole.ADMIN,
      }),
    );
    console.log(`Seeded ADMIN user: ${adminEmail}`);
  } finally {
    await AppDataSource.destroy();
  }
}

await seedAdmin();
