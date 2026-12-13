import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '@nestjs/authentication';
import { SkipThrottle } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { HealthResponseDto } from './dto/health-response.dto.js';

const HEALTH_OK_ART = [
  '   .     *     .   |-o-|   .',
  '|-o-|   .---.    *     .    ',
  '  .    | (o) |     .   |-o-|',
  "*       '---'   .    *      ",
];

const HEALTH_ERROR_ART = [
  '   .     *     .   |-x-|   .',
  '|-x-|   .---.    *     .    ',
  '  .    | (x) |     .   |-x-|',
  "*       '---'   .    *      ",
];

@ApiTags('Health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Readiness check including database connectivity' })
  @ApiOkResponse({
    description: 'Service and database are reachable',
    type: HealthResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'Database is unreachable',
    type: HealthResponseDto,
  })
  async check(): Promise<HealthResponseDto> {
    const timestamp = new Date().toISOString();
    try {
      await this.dataSource.query('SELECT 1');
      return {
        status: 'ok',
        database: 'up',
        message: 'The Force is strong with this API.',
        art: HEALTH_OK_ART,
        timestamp,
      };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        message: 'I have a bad feeling about this...',
        art: HEALTH_ERROR_ART,
        timestamp,
      });
    }
  }
}
