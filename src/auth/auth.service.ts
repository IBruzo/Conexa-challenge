import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { UsersService, type PublicUser } from '../users/users.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { SignupDto } from './dto/signup.dto.js';

export interface AuthTokenResponse {
  accessToken: string;
  expiresIn: number;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  async signup(dto: SignupDto): Promise<AuthTokenResponse> {
    const passwordHash = await this.passwordHasher.hash(dto.password);
    const user = await this.usersService.createRegularUser({
      email: dto.email,
      name: dto.name,
      passwordHash,
    });
    const issued = await this.tokenService.issue(user.id, {
      method: 'password',
    });

    return {
      accessToken: issued.accessToken,
      expiresIn: issued.expiresIn,
      user,
    };
  }

  async login(dto: LoginDto): Promise<AuthTokenResponse> {
    const found = await this.usersService.findCredentialsByEmail(dto.email);
    const valid = await this.passwordHasher.verify(
      dto.password,
      found?.passwordHash,
    );

    if (!valid || !found) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      const upgradedHash = await this.passwordHasher.hash(dto.password);
      await this.usersService.updatePasswordHash(found.user.id, upgradedHash);
    }

    const issued = await this.tokenService.issue(found.user.id, {
      method: 'password',
    });

    return {
      accessToken: issued.accessToken,
      expiresIn: issued.expiresIn,
      user: found.user,
    };
  }
}
