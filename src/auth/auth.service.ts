import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { UserResponseDto } from '../users/dto/user-response.dto.js';
import { UsersService } from '../users/users.service.js';
import type { AuthResponseDto } from './dto/auth-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { SignupDto } from './dto/signup.dto.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  async signup(dto: SignupDto): Promise<AuthResponseDto> {
    const passwordHash = await this.passwordHasher.hash(dto.password);
    const user = await this.usersService.createRegularUser({
      email: dto.email,
      name: dto.name,
      passwordHash,
    });
    const issued = await this.tokenService.issue(user.id, {
      method: 'password',
    });

    this.logger.log('User registered', {
      userId: user.id,
      role: user.role,
    });

    return {
      accessToken: issued.accessToken,
      expiresIn: issued.expiresIn,
      user: UserResponseDto.fromUser(user),
    };
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const found = await this.usersService.findCredentialsByEmail(dto.email);
    const valid = await this.passwordHasher.verify(
      dto.password,
      found?.passwordHash,
    );

    if (!valid || !found) {
      this.logger.warn('Authentication failed', {
        reason: 'invalid_credentials',
      });
      throw new UnauthorizedException(
        'Invalid email or password. Verify your credentials and try again.',
      );
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      const upgradedHash = await this.passwordHasher.hash(dto.password);
      await this.usersService.updatePasswordHash(found.user.id, upgradedHash);
      this.logger.log('Password hash upgraded', { userId: found.user.id });
    }

    const issued = await this.tokenService.issue(found.user.id, {
      method: 'password',
    });

    this.logger.log('User authenticated', {
      userId: found.user.id,
      role: found.user.role,
    });

    return {
      accessToken: issued.accessToken,
      expiresIn: issued.expiresIn,
      user: UserResponseDto.fromUser(found.user),
    };
  }
}
