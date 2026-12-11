import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../config/env.schema.js';
import {
  swapiFilmsResponseSchema,
  type SwapiMoviePayload,
} from './swapi.types.js';

@Injectable()
export class SwapiClient {
  private readonly logger = new Logger(SwapiClient.name);

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {}

  async fetchFilms(): Promise<SwapiMoviePayload[]> {
    const baseUrl = this.configService.get('SWAPI_BASE_URL', { infer: true });
    const timeoutMs = this.configService.get('SWAPI_TIMEOUT_MS', {
      infer: true,
    });
    const endpoint = `${baseUrl.replace(/\/$/, '')}/films`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      this.logger.error(`Failed to reach SWAPI at ${endpoint}`, error);
      throw new BadGatewayException('Unable to reach Star Wars API');
    }

    if (!response.ok) {
      this.logger.error(`SWAPI returned HTTP ${response.status}`);
      throw new BadGatewayException(
        `Star Wars API responded with status ${response.status}`,
      );
    }

    const rawJson: unknown = await response.json();
    const parsed = swapiFilmsResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      this.logger.error(
        `Unexpected SWAPI payload shape: ${parsed.error.message}`,
      );
      throw new BadGatewayException('Unexpected response format from SWAPI');
    }

    return parsed.data.result.map((item) => ({
      swapiUid: item.uid,
      title: item.properties.title,
      episodeId: item.properties.episode_id,
      openingCrawl: item.properties.opening_crawl,
      director: item.properties.director,
      producer: item.properties.producer,
      releaseDate: item.properties.release_date,
      swapiUrl: item.properties.url,
    }));
  }
}
