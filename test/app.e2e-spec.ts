import { Test } from '@nestjs/testing';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HealthController } from '../src/health/health.controller.js';

describe('Health (e2e)', () => {
  let app: INestApplication;
  const queryMock = vi.fn();

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: DataSource, useValue: { query: queryMock } }],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    queryMock.mockReset();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health returns 200 when database is reachable', async () => {
    queryMock.mockResolvedValueOnce([{ '?column?': 1 }]);

    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);

    expect(response.body).toMatchObject({
      status: 'ok',
      database: 'up',
    });
    expect(queryMock).toHaveBeenCalledWith('SELECT 1');
  });

  it('GET /health returns 503 when database is unreachable', async () => {
    queryMock.mockRejectedValueOnce(new Error('connection refused'));

    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(503);

    expect(response.body).toMatchObject({
      status: 'error',
      database: 'down',
    });
  });
});
