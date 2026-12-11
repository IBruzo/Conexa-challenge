import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { User } from './entities/user.entity.js';
import { UserRole } from './enums/user-role.enum.js';

export type PublicUser = Omit<User, 'passwordHash'>;

export interface UserCredentials {
  user: PublicUser;
  passwordHash: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  async findById(id: string): Promise<PublicUser | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const record = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: normalizedEmail })
      .getOne();

    if (!record) return null;

    const { passwordHash, ...user } = record;
    return { user, passwordHash };
  }

  async createRegularUser(params: {
    email: string;
    name: string;
    passwordHash: string;
  }): Promise<PublicUser> {
    const entity = this.usersRepository.create({
      email: params.email.trim().toLowerCase(),
      name: params.name.trim(),
      passwordHash: params.passwordHash,
      role: UserRole.REGULAR,
    });

    try {
      const saved = await this.usersRepository.save(entity);
      const { passwordHash: _, ...publicUser } = saved;
      return publicUser;
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException('A user with this email already exists');
      }
      throw error;
    }
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.usersRepository.update({ id }, { passwordHash });
  }

  private isUniqueViolation(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const driverError = error.driverError as { code?: string } | undefined;
    return driverError?.code === '23505';
  }
}
