import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'luke.skywalker@rebellion.org' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'MayTheForce2026!' })
  @IsString()
  @MinLength(1)
  password: string;
}
