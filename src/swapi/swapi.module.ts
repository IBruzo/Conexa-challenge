import { Module } from '@nestjs/common';
import { SwapiClient } from './swapi.client.js';

@Module({
  providers: [SwapiClient],
  exports: [SwapiClient],
})
export class SwapiModule {}
