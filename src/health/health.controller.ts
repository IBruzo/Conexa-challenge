import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '@nestjs/authentication';
import { DataSource } from 'typeorm';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Health and database readiness check' })
  @ApiOkResponse({ description: 'Service and database are reachable' })
  @ApiServiceUnavailableResponse({ description: 'Database is unreachable' })
  async check() {
    const timestamp = new Date().toISOString();
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'ok', database: 'up', timestamp };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        timestamp,
      });
    }
  }
}
