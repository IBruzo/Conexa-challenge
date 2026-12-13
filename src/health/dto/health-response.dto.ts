import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({ enum: ['ok', 'error'], example: 'ok' })
  status: 'ok' | 'error';

  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  database: 'up' | 'down';

  @ApiProperty({ example: 'The Force is strong with this API.' })
  message: string;

  @ApiProperty({
    type: [String],
    example: [
      '   .     *     .   |-o-|   .',
      '|-o-|   .---.    *     .    ',
      '  .    | (o) |     .   |-o-|',
      '*       \'---\'   .    *      ',
    ],
  })
  art: string[];

  @ApiProperty({ format: 'date-time', example: '2026-12-13T13:00:00.000Z' })
  timestamp: string;
}
