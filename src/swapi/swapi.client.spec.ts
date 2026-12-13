import {
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../config/env.schema.js';
import { SwapiClient } from './swapi.client.js';

class TestableSwapiClient extends SwapiClient {
  readonly delays: number[] = [];

  protected override delay(ms: number): Promise<void> {
    this.delays.push(ms);
    return Promise.resolve();
  }
}

const validSwapiPayload = {
  message: 'ok',
  result: [
    {
      uid: '1',
      description: 'A Star Wars Film',
      properties: {
        title: 'A New Hope',
        episode_id: 4,
        opening_crawl: 'It is a period of civil war...',
        director: 'George Lucas',
        producer: 'Gary Kurtz, Rick McCallum',
        release_date: '1977-05-25',
        url: 'https://www.swapi.tech/api/films/1',
      },
    },
  ],
};

describe('SwapiClient', () => {
  const fetchMock = vi.fn<typeof fetch>();

  const createClient = () => {
    const config = {
      get: vi.fn((key: keyof EnvConfig) => {
        if (key === 'SWAPI_BASE_URL') return 'https://www.swapi.tech/api';
        if (key === 'SWAPI_TIMEOUT_MS') return 5000;
        return undefined;
      }),
    } as unknown as ConfigService<EnvConfig, true>;

    return new TestableSwapiClient(config);
  };

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches and maps films on 200 OK', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(validSwapiPayload), { status: 200 }),
    );
    const client = createClient();

    const films = await client.fetchFilms();

    expect(films).toEqual([
      {
        swapiUid: '1',
        title: 'A New Hope',
        episodeId: 4,
        openingCrawl: 'It is a period of civil war...',
        director: 'George Lucas',
        producer: 'Gary Kurtz, Rick McCallum',
        releaseDate: '1977-05-25',
        swapiUrl: 'https://www.swapi.tech/api/films/1',
      },
    ]);
    expect(client.delays).toEqual([]);
  });

  it('retries on 429 respecting Retry-After capped to 5000ms and succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '2' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(validSwapiPayload), { status: 200 }),
      );
    const client = createClient();

    const films = await client.fetchFilms();

    expect(films).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(client.delays).toEqual([2000]);
  });

  it('caps Retry-After delay to 5000ms and throws 503 when 429 exhausts retries', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '60' },
        }),
      ),
    );
    const client = createClient();

    await expect(client.fetchFilms()).rejects.toThrow(
      new ServiceUnavailableException(
        'Star Wars API rate limit exceeded. Please retry later.',
      ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(client.delays).toEqual([5000, 5000]);
  });

  it('retries on transient 503 with exponential backoff and succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }))
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(validSwapiPayload), { status: 200 }),
      );
    const client = createClient();

    const films = await client.fetchFilms();

    expect(films).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(client.delays).toEqual([500, 1000]);
  });

  it('does not retry on non-retryable 404', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
    const client = createClient();

    await expect(client.fetchFilms()).rejects.toThrow(
      new BadGatewayException('Star Wars API responded with status 404.'),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(client.delays).toEqual([]);
  });

  it('retries on network errors and throws 502 when retries are exhausted', async () => {
    fetchMock.mockRejectedValue(new Error('network timeout'));
    const client = createClient();

    await expect(client.fetchFilms()).rejects.toThrow(
      new BadGatewayException(
        'Unable to reach Star Wars API after multiple attempts.',
      ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(client.delays).toEqual([500, 1000]);
  });

  it('throws 502 instead of 500 when SWAPI returns malformed JSON', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<html>502 Bad Gateway</html>', { status: 200 }),
    );
    const client = createClient();

    await expect(client.fetchFilms()).rejects.toThrow(
      new BadGatewayException(
        'Star Wars API returned a non-JSON or malformed response.',
      ),
    );
  });

  it('throws 502 when SWAPI response violates expected schema', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'ok', result: [{ bad: true }] }), {
        status: 200,
      }),
    );
    const client = createClient();

    await expect(client.fetchFilms()).rejects.toThrow(
      new BadGatewayException(
        'Star Wars API returned an unexpected response schema.',
      ),
    );
  });
});
