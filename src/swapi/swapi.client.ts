import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../config/env.schema.js';
import {
  swapiFilmsResponseSchema,
  type SwapiMoviePayload,
} from './swapi.types.js';

const MAX_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 5000;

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

    const response = await this.fetchWithRetry(endpoint, timeoutMs);

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch (error) {
      this.logger.error('SWAPI returned malformed JSON', error);
      throw new BadGatewayException(
        'Star Wars API returned a non-JSON or malformed response.',
      );
    }

    const parsed = swapiFilmsResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      this.logger.error(
        `Unexpected SWAPI payload shape: ${parsed.error.message}`,
      );
      throw new BadGatewayException(
        'Star Wars API returned an unexpected response schema.',
      );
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

  private async fetchWithRetry(
    endpoint: string,
    timeoutMs: number,
  ): Promise<Response> {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      let response: Response;
      try {
        response = await fetch(endpoint, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        if (attempt < MAX_RETRIES) {
          const delayMs = this.computeBackoffMs(attempt);
          this.logger.warn(
            `SWAPI request failed (attempt ${attempt + 1}/${MAX_RETRIES + 1}); retrying in ${delayMs}ms`,
          );
          await this.delay(delayMs);
          continue;
        }
        this.logger.error(`Failed to reach SWAPI at ${endpoint}`, error);
        throw new BadGatewayException(
          'Unable to reach Star Wars API after multiple attempts.',
        );
      }

      if (response.ok) {
        return response;
      }

      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < MAX_RETRIES) {
        const delayMs = this.resolveRetryDelayMs(response, attempt);
        await response.body?.cancel();
        this.logger.warn(
          `SWAPI responded with HTTP ${response.status} (attempt ${attempt + 1}/${MAX_RETRIES + 1}); retrying in ${delayMs}ms`,
        );
        await this.delay(delayMs);
        continue;
      }

      await response.body?.cancel();
      this.logger.error(`SWAPI returned HTTP ${response.status}`);
      if (response.status === 429) {
        throw new ServiceUnavailableException(
          'Star Wars API rate limit exceeded. Please retry later.',
        );
      }
      throw new BadGatewayException(
        `Star Wars API responded with status ${response.status}.`,
      );
    }

    throw new BadGatewayException('Unable to reach Star Wars API.');
  }

  private resolveRetryDelayMs(response: Response, attempt: number): number {
    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after');
      const parsedSeconds = retryAfter ? Number(retryAfter) : Number.NaN;
      if (Number.isFinite(parsedSeconds) && parsedSeconds > 0) {
        return Math.min(parsedSeconds * 1000, MAX_RETRY_DELAY_MS);
      }
    }
    return this.computeBackoffMs(attempt);
  }

  private computeBackoffMs(attempt: number): number {
    return Math.min(BASE_RETRY_DELAY_MS * 2 ** attempt, MAX_RETRY_DELAY_MS);
  }

  protected delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
