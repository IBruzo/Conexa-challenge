import { createHmac, randomUUID } from 'node:crypto';
import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  AuthenticationModule,
  PasswordHasher,
  TokenService,
} from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import request from 'supertest';
import { DataSource, QueryFailedError } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../src/app.configure.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { validateEnv, type EnvConfig } from '../src/config/env.schema.js';
import { HealthModule } from '../src/health/health.module.js';
import { Movie } from '../src/movies/entities/movie.entity.js';
import { MoviesModule } from '../src/movies/movies.module.js';
import { RateLimitModule } from '../src/security/rate-limit.module.js';
import { SwapiClient } from '../src/swapi/swapi.client.js';
import { User } from '../src/users/entities/user.entity.js';
import { UserRole } from '../src/users/enums/user-role.enum.js';

const TEST_JWT_SECRET = 'test-super-secret-signing-key-at-least-32-chars!!';
const WRONG_JWT_SECRET = 'wrong-secret-signing-key-at-least-32-chars-long!';

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signCustomJwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  secret?: string,
): string {
  const encodedHeader = base64Url(JSON.stringify(header));
  const encodedPayload = base64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  if (!secret) {
    return `${signingInput}.`;
  }
  const sig = createHmac('sha256', secret).update(signingInput).digest();
  return `${signingInput}.${base64Url(sig)}`;
}

function cloneUser(user: User, patch: Partial<User> = {}): User {
  return Object.assign(new User(), user, patch);
}

function cloneMovie(movie: Movie, patch: Partial<Movie> = {}): Movie {
  return Object.assign(new Movie(), movie, patch);
}

interface InMemoryStores {
  users: Map<string, User>;
  movies: Map<string, Movie>;
}

function createInMemoryRepositories(stores: InMemoryStores) {
  const userRepo = {
    findOne: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
      for (const user of stores.users.values()) {
        if (where.id && user.id === where.id) {
          const { passwordHash: _, ...withoutHash } = user;
          return withoutHash;
        }
        if (where.email && user.email === where.email) {
          const { passwordHash: _, ...withoutHash } = user;
          return withoutHash;
        }
      }
      return null;
    }),
    createQueryBuilder: vi.fn(() => {
      let targetEmail = '';
      return {
        addSelect() {
          return this;
        },
        where(_clause: string, params: { email: string }) {
          targetEmail = params.email;
          return this;
        },
        async getOne() {
          for (const user of stores.users.values()) {
            if (user.email === targetEmail) {
              return cloneUser(user);
            }
          }
          return null;
        },
      };
    }),
    create: vi.fn((data: Partial<User>) =>
      Object.assign(new User(), {
        id: randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      }),
    ),
    save: vi.fn(async (entity: User) => {
      for (const existing of stores.users.values()) {
        if (existing.email === entity.email && existing.id !== entity.id) {
          throw new QueryFailedError('INSERT INTO users', [], {
            code: '23505',
          } as unknown as Error);
        }
      }
      const saved = cloneUser(entity);
      stores.users.set(saved.id, saved);
      return cloneUser(saved);
    }),
    update: vi.fn(async ({ id }: { id: string }, partial: Partial<User>) => {
      const existing = stores.users.get(id);
      if (!existing) return { affected: 0 };
      stores.users.set(
        id,
        cloneUser(existing, { ...partial, updatedAt: new Date() }),
      );
      return { affected: 1 };
    }),
  };

  const movieRepo = {
    createQueryBuilder: vi.fn(() => {
      let searchTerm: string | undefined;
      let directorTerm: string | undefined;
      let episodeIdFilter: number | undefined;
      const orderBys: Array<{ field: keyof Movie; direction: 'ASC' | 'DESC' }> =
        [];
      let skipVal = 0;
      let takeVal = 20;

      const stripLike = (pattern: string) =>
        pattern
          .replace(/^%|%$/g, '')
          .replace(/\\([%_\\])/g, '$1')
          .toLowerCase();

      return {
        andWhere(
          _clause: string,
          params?: {
            search?: string;
            director?: string;
            episodeId?: number;
          },
        ) {
          if (params?.search) searchTerm = stripLike(params.search);
          if (params?.director) directorTerm = stripLike(params.director);
          if (params?.episodeId !== undefined) {
            episodeIdFilter = params.episodeId;
          }
          return this;
        },
        orderBy(column: string, direction: 'ASC' | 'DESC' = 'ASC') {
          orderBys.length = 0;
          orderBys.push({
            field: column.replace(/^movie\./, '') as keyof Movie,
            direction,
          });
          return this;
        },
        addOrderBy(column: string, direction: 'ASC' | 'DESC' = 'ASC') {
          orderBys.push({
            field: column.replace(/^movie\./, '') as keyof Movie,
            direction,
          });
          return this;
        },
        skip(val: number) {
          skipVal = val;
          return this;
        },
        take(val: number) {
          takeVal = val;
          return this;
        },
        async getManyAndCount() {
          let results = [...stores.movies.values()];
          if (searchTerm) {
            results = results.filter(
              (m) =>
                m.title.toLowerCase().includes(searchTerm!) ||
                m.director.toLowerCase().includes(searchTerm!) ||
                m.producer.toLowerCase().includes(searchTerm!),
            );
          }
          if (directorTerm) {
            results = results.filter((m) =>
              m.director.toLowerCase().includes(directorTerm!),
            );
          }
          if (episodeIdFilter !== undefined) {
            results = results.filter((m) => m.episodeId === episodeIdFilter);
          }
          results.sort((a, b) => {
            for (const { field, direction } of orderBys) {
              const av = a[field];
              const bv = b[field];
              if (av === bv) continue;
              if (av === null || av === undefined) return 1;
              if (bv === null || bv === undefined) return -1;
              const cmp =
                av instanceof Date && bv instanceof Date
                  ? av.getTime() - bv.getTime()
                  : typeof av === 'number' && typeof bv === 'number'
                    ? av - bv
                    : String(av).localeCompare(String(bv));
              if (cmp !== 0) return direction === 'DESC' ? -cmp : cmp;
            }
            return 0;
          });
          return [results.slice(skipVal, skipVal + takeVal), results.length];
        },
      };
    }),
    find: vi.fn(
      async ({
        where,
      }: {
        where?: {
          swapiUid?: { _type?: string };
          releaseDate?: { _value?: string[] };
        };
      }) => {
        const wantsNullUid = where?.swapiUid?._type === 'isNull';
        const releaseDates = where?.releaseDate?._value;
        return [...stores.movies.values()].filter((m) => {
          if (wantsNullUid && m.swapiUid !== null) return false;
          if (releaseDates && !releaseDates.includes(m.releaseDate)) {
            return false;
          }
          return true;
        });
      },
    ),
    findOne: vi.fn(async ({ where }: { where: { id: string } }) => {
      return stores.movies.get(where.id) ?? null;
    }),
    create: vi.fn((data: Partial<Movie>) =>
      Object.assign(new Movie(), {
        id: randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      }),
    ),
    save: vi.fn(async (entity: Movie) => {
      for (const existing of stores.movies.values()) {
        if (existing.id === entity.id) continue;
        const sameTitleAndDate =
          existing.title.toLowerCase() === entity.title.toLowerCase() &&
          existing.releaseDate === entity.releaseDate;
        const sameSwapiUid =
          entity.swapiUid !== null && existing.swapiUid === entity.swapiUid;
        if (sameTitleAndDate || sameSwapiUid) {
          throw new QueryFailedError('INSERT INTO movies', [], {
            code: '23505',
          } as unknown as Error);
        }
      }
      const saved = cloneMovie(entity);
      stores.movies.set(saved.id, saved);
      return cloneMovie(saved);
    }),
    update: vi.fn(async ({ id }: { id: string }, partial: Partial<Movie>) => {
      const existing = stores.movies.get(id);
      if (!existing) return { affected: 0 };
      const candidate = cloneMovie(existing, {
        ...partial,
        updatedAt: new Date(),
      });
      for (const other of stores.movies.values()) {
        if (other.id === id) continue;
        const sameTitleAndDate =
          other.title.toLowerCase() === candidate.title.toLowerCase() &&
          other.releaseDate === candidate.releaseDate;
        const sameSwapiUid =
          candidate.swapiUid !== null && other.swapiUid === candidate.swapiUid;
        if (sameTitleAndDate || sameSwapiUid) {
          throw new QueryFailedError('UPDATE movies', [], {
            code: '23505',
          } as unknown as Error);
        }
      }
      stores.movies.set(id, candidate);
      return { affected: 1 };
    }),
    delete: vi.fn(async ({ id }: { id: string }) => {
      const existed = stores.movies.delete(id);
      return { affected: existed ? 1 : 0 };
    }),
    upsert: vi.fn(async (items: Partial<Movie>[]) => {
      for (const item of items) {
        const existing = [...stores.movies.values()].find(
          (m) => m.swapiUid && m.swapiUid === item.swapiUid,
        );
        if (existing) {
          stores.movies.set(
            existing.id,
            cloneMovie(existing, { ...item, updatedAt: new Date() }),
          );
        } else {
          const id = randomUUID();
          stores.movies.set(
            id,
            Object.assign(new Movie(), {
              id,
              swapiUid: item.swapiUid ?? null,
              title: item.title ?? '',
              episodeId: item.episodeId ?? null,
              openingCrawl: item.openingCrawl ?? null,
              director: item.director ?? '',
              producer: item.producer ?? '',
              releaseDate: item.releaseDate ?? '1977-05-25',
              swapiUrl: item.swapiUrl ?? null,
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          );
        }
      }
      return { identifiers: [], generatedMaps: [], raw: [] };
    }),
  };

  return { userRepo, movieRepo };
}

interface SecurityAppHandle {
  app: NestExpressApplication;
  stores: InMemoryStores;
  tokenService: TokenService;
  hasher: PasswordHasher;
  swapiFetchMock: ReturnType<typeof vi.fn>;
  seedUser: (email: string, password: string, role: UserRole) => Promise<User>;
  seedMovie: () => Movie;
}

async function createSecurityTestApp(
  envOverrides: Record<string, string | undefined> = {},
): Promise<SecurityAppHandle> {
  const stores: InMemoryStores = {
    users: new Map(),
    movies: new Map(),
  };
  const { userRepo, movieRepo } = createInMemoryRepositories(stores);
  const swapiFetchMock = vi.fn(async () => [
    {
      swapiUid: '1',
      title: 'A New Hope',
      episodeId: 4,
      openingCrawl: 'It is a period of civil war...',
      director: 'George Lucas',
      producer: 'Gary Kurtz',
      releaseDate: '1977-05-25',
      swapiUrl: 'https://www.swapi.tech/api/films/1',
    },
  ]);

  const rawEnv: Record<string, string | undefined> = {
    NODE_ENV: 'test',
    JWT_SECRET: TEST_JWT_SECRET,
    JWT_TTL: '15m',
    FORCE_HTTPS: 'false',
    TRUST_PROXY: 'false',
    ENABLE_SWAGGER: 'false',
    CORS_ORIGINS: 'https://trusted.conexa.test',
    THROTTLE_TTL_MS: '60000',
    THROTTLE_LIMIT: '100',
    ...envOverrides,
  };

  const fastHasher = new PasswordHasher({ logN: 10 });
  const mockDataSource = {
    options: { type: 'postgres' },
    query: vi.fn(async () => [{ '?column?': 1 }]),
    getRepository: vi.fn((entity: unknown) =>
      entity === User ? userRepo : movieRepo,
    ),
  };

  @Global()
  @Module({
    providers: [{ provide: DataSource, useValue: mockDataSource }],
    exports: [DataSource],
  })
  class MockDatabaseModule {}

  const moduleFixture = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => validateEnv(rawEnv)],
      }),
      MockDatabaseModule,
      AuthenticationModule.forRootAsync({
        inject: [ConfigService],
        useFactory: (config: ConfigService<EnvConfig, true>) => ({
          accessToken: {
            key: config.get('JWT_SECRET', { infer: true }),
            ttl: config.get('JWT_TTL', { infer: true }),
          },
          refreshToken: false,
        }),
      }),
      AuthorizationModule.forRoot(),
      RateLimitModule,
      HealthModule,
      AuthModule,
      MoviesModule,
    ],
  })
    .overrideProvider(getRepositoryToken(User))
    .useValue(userRepo)
    .overrideProvider(getRepositoryToken(Movie))
    .useValue(movieRepo)
    .overrideProvider(SwapiClient)
    .useValue({ fetchFilms: swapiFetchMock })
    .overrideProvider(PasswordHasher)
    .useValue(fastHasher)
    .compile();

  const app = moduleFixture.createNestApplication<NestExpressApplication>();
  const config = app.get(ConfigService<EnvConfig, true>);
  configureApp(app, config);
  await app.init();

  const tokenService = app.get(TokenService);

  const seedUser = async (
    email: string,
    password: string,
    role: UserRole,
  ): Promise<User> => {
    const passwordHash = await fastHasher.hash(password);
    const user: User = {
      id: randomUUID(),
      email: email.toLowerCase(),
      name: role === UserRole.ADMIN ? 'Admin User' : 'Regular User',
      passwordHash,
      role,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    stores.users.set(user.id, user);
    return user;
  };

  const seedMovie = (): Movie => {
    const movie: Movie = {
      id: randomUUID(),
      swapiUid: null,
      title: 'The Empire Strikes Back',
      episodeId: 5,
      openingCrawl: 'It is a dark time for the Rebellion.',
      director: 'Irvin Kershner',
      producer: 'Gary Kurtz',
      releaseDate: '1980-05-21',
      swapiUrl: 'https://www.swapi.tech/api/films/2',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    stores.movies.set(movie.id, movie);
    return movie;
  };

  return {
    app,
    stores,
    tokenService,
    hasher: fastHasher,
    swapiFetchMock,
    seedUser,
    seedMovie,
  };
}

describe('Endpoint Security Audit Suite (e2e)', () => {
  let ctx: SecurityAppHandle;
  let regularUser: User;
  let adminUser: User;
  let regularToken: string;
  let adminToken: string;
  let movieId: string;

  beforeAll(async () => {
    ctx = await createSecurityTestApp();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    ctx.stores.users.clear();
    ctx.stores.movies.clear();
    ctx.swapiFetchMock.mockClear();

    regularUser = await ctx.seedUser(
      'regular@rebellion.org',
      'RegularPass2026!',
      UserRole.REGULAR,
    );
    adminUser = await ctx.seedUser(
      'admin@rebellion.org',
      'AdminPass2026!',
      UserRole.ADMIN,
    );
    regularToken = (await ctx.tokenService.issue(regularUser.id)).accessToken;
    adminToken = (await ctx.tokenService.issue(adminUser.id)).accessToken;
    movieId = ctx.seedMovie().id;
  });

  describe('1. Route inventory & authorization matrix', () => {
    it('accounts for every Express route mounted at runtime', () => {
      const expressApp = ctx.app.getHttpAdapter().getInstance() as unknown as {
        router?: { stack?: Array<{ route?: { path: string; methods: Record<string, boolean> } }> };
        _router?: { stack?: Array<{ route?: { path: string; methods: Record<string, boolean> } }> };
      };
      const stack = expressApp.router?.stack ?? expressApp._router?.stack ?? [];
      const mountedRoutes = stack
        .filter((layer) => layer.route !== undefined)
        .flatMap((layer) =>
          Object.keys(layer.route!.methods)
            .filter((method) => layer.route!.methods[method])
            .map((method) => `${method.toUpperCase()} ${layer.route!.path}`),
        )
        .sort();

      expect(mountedRoutes).toEqual([
        'DELETE /movies/:id',
        'GET /auth/me',
        'GET /health',
        'GET /movies',
        'GET /movies/:id',
        'PATCH /movies/:id',
        'POST /auth/login',
        'POST /auth/signup',
        'POST /movies',
        'POST /movies/sync',
      ]);
    });

    it('enforces unauthenticated 401 on every protected route and allows public routes', async () => {
      const server = ctx.app.getHttpServer();

      await request(server).get('/health').expect(200);
      await request(server).get('/movies').expect(200);

      await request(server).get('/auth/me').expect(401);
      await request(server).get(`/movies/${movieId}`).expect(401);
      await request(server).post('/movies').send({}).expect(401);
      await request(server).patch(`/movies/${movieId}`).send({}).expect(401);
      await request(server).delete(`/movies/${movieId}`).expect(401);
      await request(server).post('/movies/sync').expect(401);
    });

    it('enforces strict RBAC for REGULAR vs ADMIN across all protected routes', async () => {
      const server = ctx.app.getHttpServer();
      const validMoviePayload = {
        title: 'Return of the Jedi',
        episodeId: 6,
        director: 'Richard Marquand',
        producer: 'Howard G. Kazanjian',
        releaseDate: '1983-05-25',
      };

      await request(server)
        .get('/auth/me')
        .set('Authorization', `Bearer ${regularToken}`)
        .expect(200);
      await request(server)
        .get('/auth/me')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(server)
        .get(`/movies/${movieId}`)
        .set('Authorization', `Bearer ${regularToken}`)
        .expect(200);
      await request(server)
        .get(`/movies/${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(403);

      await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${regularToken}`)
        .send(validMoviePayload)
        .expect(403);
      const created = await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validMoviePayload)
        .expect(201);

      await request(server)
        .patch(`/movies/${movieId}`)
        .set('Authorization', `Bearer ${regularToken}`)
        .send({ title: 'Unauthorized Edit' })
        .expect(403);
      await request(server)
        .patch(`/movies/${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Authorized Edit' })
        .expect(200);

      await request(server)
        .post('/movies/sync')
        .set('Authorization', `Bearer ${regularToken}`)
        .expect(403);
      await request(server)
        .post('/movies/sync')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(server)
        .delete(`/movies/${created.body.id}`)
        .set('Authorization', `Bearer ${regularToken}`)
        .expect(403);
      await request(server)
        .delete(`/movies/${created.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);
    });
  });

  describe('2. JWT tampering, revocation, and live role updates', () => {
    it('rejects malformed, alg:none, wrong-secret, expired, and non-UUID sub tokens with 401', async () => {
      const server = ctx.app.getHttpServer();
      const nowSec = Math.floor(Date.now() / 1000);

      const algNoneToken = signCustomJwt(
        { alg: 'none', typ: 'JWT' },
        { sub: adminUser.id, iat: nowSec, exp: nowSec + 600 },
      );
      const wrongSecretToken = signCustomJwt(
        { alg: 'HS256', typ: 'JWT' },
        { sub: adminUser.id, iat: nowSec, exp: nowSec + 600 },
        WRONG_JWT_SECRET,
      );
      const expiredToken = signCustomJwt(
        { alg: 'HS256', typ: 'JWT' },
        { sub: adminUser.id, iat: nowSec - 1200, exp: nowSec - 600 },
        TEST_JWT_SECRET,
      );
      const nonUuidSubToken = signCustomJwt(
        { alg: 'HS256', typ: 'JWT' },
        { sub: 'not-a-valid-uuid', iat: nowSec, exp: nowSec + 600 },
        TEST_JWT_SECRET,
      );

      for (const badToken of [
        'not.a.jwt',
        algNoneToken,
        wrongSecretToken,
        expiredToken,
        nonUuidSubToken,
      ]) {
        await request(server)
          .get('/auth/me')
          .set('Authorization', `Bearer ${badToken}`)
          .expect(401);
      }
    });

    it('immediately reflects user deletion and role demotion without waiting for JWT expiry', async () => {
      const server = ctx.app.getHttpServer();

      adminUser.role = UserRole.REGULAR;
      ctx.stores.users.set(adminUser.id, adminUser);

      await request(server)
        .post('/movies/sync')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(403);

      ctx.stores.users.delete(regularUser.id);

      await request(server)
        .get('/auth/me')
        .set('Authorization', `Bearer ${regularToken}`)
        .expect(401);
    });
  });

  describe('3. Auth hardening, mass assignment, and input boundary checks', () => {
    it('blocks role escalation via mass assignment and never leaks passwordHash', async () => {
      const server = ctx.app.getHttpServer();

      await request(server)
        .post('/auth/signup')
        .send({
          email: 'escalate@rebellion.org',
          name: 'Sneaky User',
          password: 'ValidPassword123!',
          role: 'ADMIN',
        })
        .expect(400);

      await request(server)
        .post('/auth/signup')
        .send({
          email: 'blankname@rebellion.org',
          name: '     ',
          password: 'ValidPassword123!',
        })
        .expect(400);

      const res = await request(server)
        .post('/auth/signup')
        .send({
          email: 'newuser@rebellion.org',
          name: '  Leia Organa  ',
          password: 'ValidPassword123!',
        })
        .expect(201);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['pragma']).toBe('no-cache');
      expect(res.body.user.role).toBe(UserRole.REGULAR);
      expect(res.body.user.name).toBe('Leia Organa');
      expect(res.body.user.passwordHash).toBeUndefined();
    });

    it('returns identical 401 errors for unknown email vs wrong password and rejects oversized passwords', async () => {
      const server = ctx.app.getHttpServer();

      const unknownRes = await request(server)
        .post('/auth/login')
        .send({ email: 'nobody@rebellion.org', password: 'WrongPassword123!' })
        .expect(401);

      const wrongPassRes = await request(server)
        .post('/auth/login')
        .send({ email: 'regular@rebellion.org', password: 'WrongPassword123!' })
        .expect(401);

      expect(unknownRes.body.message).toBe(wrongPassRes.body.message);

      await request(server)
        .post('/auth/login')
        .send({
          email: 'regular@rebellion.org',
          password: 'A'.repeat(200),
        })
        .expect(400);
    });

    it('rejects unsafe URLs, overflowing integers, oversized fields, bad UUIDs, and extreme pagination', async () => {
      const server = ctx.app.getHttpServer();
      const baseMovie = {
        title: 'Andor',
        director: 'Toby Haynes',
        producer: 'Sanne Wohlenberg',
        releaseDate: '2022-09-21',
      };

      for (const badUrl of [
        'javascript:alert(1)',
        'http://www.swapi.tech/api/films/1',
        'ftp://evil.example/file',
      ]) {
        await request(server)
          .post('/movies')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ ...baseMovie, swapiUrl: badUrl })
          .expect(400);
      }

      await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...baseMovie, episodeId: 2_147_483_648 })
        .expect(400);

      await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...baseMovie, openingCrawl: 'x'.repeat(10_001) })
        .expect(400);

      await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...baseMovie, releaseDate: '2022-09-21T00:00:00Z' })
        .expect(400);

      await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...baseMovie, swapiUid: '999' })
        .expect(400);

      await request(server)
        .get('/movies/not-a-uuid')
        .set('Authorization', `Bearer ${regularToken}`)
        .expect(400);

      await request(server)
        .patch(`/movies/${movieId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(400);

      await request(server).get('/movies?page=10001').expect(400);
      await request(server).get('/movies?limit=101').expect(400);
      await request(server).get('/movies?page=0').expect(400);
      await request(server).get('/movies?sortBy=password').expect(400);
      await request(server).get('/movies?order=RANDOM').expect(400);
      await request(server).get('/movies?episodeId=0').expect(400);
      await request(server).get(`/movies?search=${'a'.repeat(101)}`).expect(400);
    });

    it('supports filtering by search, director, episodeId and sorting on GET /movies', async () => {
      const server = ctx.app.getHttpServer();

      await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'A New Hope',
          episodeId: 4,
          director: 'George Lucas',
          producer: 'Gary Kurtz',
          releaseDate: '1977-05-25',
        })
        .expect(201);

      await request(server)
        .post('/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Return of the Jedi',
          episodeId: 6,
          director: 'Richard Marquand',
          producer: 'Howard G. Kazanjian',
          releaseDate: '1983-05-25',
        })
        .expect(201);

      const bySearch = await request(server)
        .get('/movies?search=hope')
        .expect(200);
      expect(bySearch.body.data.map((m: { title: string }) => m.title)).toEqual(
        ['A New Hope'],
      );

      const byDirector = await request(server)
        .get('/movies?director=kershner')
        .expect(200);
      expect(
        byDirector.body.data.map((m: { title: string }) => m.title),
      ).toEqual(['The Empire Strikes Back']);

      const byEpisode = await request(server)
        .get('/movies?episodeId=6')
        .expect(200);
      expect(
        byEpisode.body.data.map((m: { title: string }) => m.title),
      ).toEqual(['Return of the Jedi']);

      const sortedDesc = await request(server)
        .get('/movies?sortBy=title&order=desc')
        .expect(200);
      expect(
        sortedDesc.body.data.map((m: { title: string }) => m.title),
      ).toEqual([
        'The Empire Strikes Back',
        'Return of the Jedi',
        'A New Hope',
      ]);
    });
  });

  describe('4. HTTP security headers, CORS allowlist, and Swagger gating', () => {
    it('sets Helmet security headers, strips X-Powered-By, and disables Swagger when ENABLE_SWAGGER=false', async () => {
      const server = ctx.app.getHttpServer();

      const res = await request(server).get('/movies').expect(200);
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['x-request-id']).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      );

      const echoed = await request(server)
        .get('/movies')
        .set('X-Request-Id', 'trace-abc-123')
        .expect(200);
      expect(echoed.headers['x-request-id']).toBe('trace-abc-123');

      const sanitized = await request(server)
        .get('/movies')
        .set('X-Request-Id', 'bad id with spaces!')
        .expect(200);
      expect(sanitized.headers['x-request-id']).not.toBe('bad id with spaces!');

      await request(server).get('/api/docs').expect(404);
      await request(server).get('/api/docs-json').expect(404);
    });

    it('allows only configured CORS_ORIGINS and rejects arbitrary origins', async () => {
      const server = ctx.app.getHttpServer();

      const allowed = await request(server)
        .get('/movies')
        .set('Origin', 'https://trusted.conexa.test')
        .expect(200);
      expect(allowed.headers['access-control-allow-origin']).toBe(
        'https://trusted.conexa.test',
      );

      const blocked = await request(server)
        .get('/movies')
        .set('Origin', 'https://evil.attacker.test')
        .expect(200);
      expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('5. HTTPS enforcement & HSTS', () => {
    it('forces HTTPS behind a trusted proxy: 308 on GET, 426 on POST/PATCH/DELETE, HSTS on HTTPS', async () => {
      const httpsCtx = await createSecurityTestApp({
        FORCE_HTTPS: 'true',
        TRUST_PROXY: '1',
      });

      try {
        const server = httpsCtx.app.getHttpServer();

        const getRedirect = await request(server)
          .get('/movies?page=1')
          .set('Host', 'api.conexa.test')
          .set('X-Forwarded-Proto', 'http')
          .expect(308);
        expect(getRedirect.headers.location).toBe(
          'https://api.conexa.test/movies?page=1',
        );

        const protocolRelative = await request(server)
          .get('//evil.attacker.test/steal')
          .set('Host', 'api.conexa.test')
          .set('X-Forwarded-Proto', 'http')
          .expect(308);
        expect(protocolRelative.headers.location).toBe(
          'https://api.conexa.test/evil.attacker.test/steal',
        );

        await request(server)
          .get('/movies')
          .set('Host', 'evil.com/injected')
          .set('X-Forwarded-Proto', 'http')
          .expect(400);

        const postBlocked = await request(server)
          .post('/auth/login')
          .set('X-Forwarded-Proto', 'http')
          .send({ email: 'a@b.com', password: 'Password123!' })
          .expect(426);
        expect(postBlocked.headers.upgrade).toBe('TLS/1.2');

        await request(server)
          .delete(`/movies/${randomUUID()}`)
          .set('X-Forwarded-Proto', 'http')
          .expect(426);

        const httpsOk = await request(server)
          .get('/movies')
          .set('X-Forwarded-Proto', 'https')
          .expect(200);
        expect(httpsOk.headers['strict-transport-security']).toContain(
          'max-age=31536000',
        );
        expect(httpsOk.headers['strict-transport-security']).toContain(
          'includeSubDomains',
        );
      } finally {
        await httpsCtx.app.close();
      }
    });

    it('uses HTTPS_REDIRECT_HOST over attacker Host header and ignores spoofed X-Forwarded-Proto when TRUST_PROXY=false', async () => {
      const strictCtx = await createSecurityTestApp({
        FORCE_HTTPS: 'true',
        TRUST_PROXY: 'false',
        HTTPS_REDIRECT_HOST: 'canonical.conexa.test',
      });

      try {
        const server = strictCtx.app.getHttpServer();

        const redirect = await request(server)
          .get('/movies')
          .set('Host', 'spoofed.evil.test')
          .set('X-Forwarded-Proto', 'https')
          .expect(308);
        expect(redirect.headers.location).toBe(
          'https://canonical.conexa.test/movies',
        );

        await request(server)
          .post('/auth/login')
          .set('X-Forwarded-Proto', 'https')
          .send({ email: 'a@b.com', password: 'Password123!' })
          .expect(426);

        const healthRes = await request(server).get('/health').expect(200);
        expect(healthRes.body.status).toBe('ok');

        await request(server).post('/health').expect(426);
      } finally {
        await strictCtx.app.close();
      }
    });
  });

  describe('6. Rate limiting (@nestjs/throttler)', () => {
    it('throttles repeated POST /auth/login attempts with 429 + Retry-After while exempting GET /health', async () => {
      const rateCtx = await createSecurityTestApp();

      try {
        const server = rateCtx.app.getHttpServer();

        for (let i = 0; i < 10; i++) {
          await request(server)
            .post('/auth/login')
            .send({ email: 'nobody@rebellion.org', password: 'WrongPassword1!' })
            .expect(401);
        }

        const throttled = await request(server)
          .post('/auth/login')
          .send({ email: 'nobody@rebellion.org', password: 'WrongPassword1!' })
          .expect(429);
        expect(throttled.headers['retry-after']).toBeDefined();

        for (let i = 0; i < 15; i++) {
          await request(server).get('/health').expect(200);
        }
      } finally {
        await rateCtx.app.close();
      }
    });
  });

  describe('7. Concurrency & idempotency', () => {
    it('allows only one 201 and rejects duplicates with 409 under concurrent signups for the same email', async () => {
      const concCtx = await createSecurityTestApp();

      try {
        const server = concCtx.app.getHttpServer();
        const emailVariants = [
          'han.solo@rebellion.org',
          'HAN.SOLO@rebellion.org',
          '  han.solo@rebellion.org  ',
          'Han.Solo@Rebellion.ORG',
          'han.solo@REBELLION.org',
        ];

        const responses = await Promise.all(
          emailVariants.map((email) =>
            request(server).post('/auth/signup').send({
              email,
              name: 'Han Solo',
              password: 'ValidPassword123!',
            }),
          ),
        );

        const statuses = responses.map((res) => res.status).sort((a, b) => a - b);
        expect(statuses).toEqual([201, 409, 409, 409, 409]);
        expect(concCtx.stores.users.size).toBe(1);
      } finally {
        await concCtx.app.close();
      }
    });

    it('converges without duplicate movies under concurrent SWAPI syncs and handles concurrent deletes atomically', async () => {
      const concCtx = await createSecurityTestApp();

      try {
        const server = concCtx.app.getHttpServer();
        const admin = await concCtx.seedUser(
          'sync-admin@rebellion.org',
          'AdminPass2026!',
          UserRole.ADMIN,
        );
        const token = (await concCtx.tokenService.issue(admin.id)).accessToken;

        const syncResponses = await Promise.all(
          Array.from({ length: 4 }, () =>
            request(server)
              .post('/movies/sync')
              .set('Authorization', `Bearer ${token}`),
          ),
        );

        expect(syncResponses.every((res) => res.status === 200)).toBe(true);
        expect(concCtx.stores.movies.size).toBe(1);

        const [syncedMovie] = [...concCtx.stores.movies.values()];
        const deleteResponses = await Promise.all(
          Array.from({ length: 5 }, () =>
            request(server)
              .delete(`/movies/${syncedMovie.id}`)
              .set('Authorization', `Bearer ${token}`),
          ),
        );

        const deleteStatuses = deleteResponses
          .map((res) => res.status)
          .sort((a, b) => a - b);
        expect(deleteStatuses).toEqual([204, 404, 404, 404, 404]);
        expect(concCtx.stores.movies.size).toBe(0);
      } finally {
        await concCtx.app.close();
      }
    });

    it('rejects duplicate manual movies with 409 and links a matching manual movie during SWAPI sync', async () => {
      const concCtx = await createSecurityTestApp();

      try {
        const server = concCtx.app.getHttpServer();
        const admin = await concCtx.seedUser(
          'dedup-admin@rebellion.org',
          'AdminPass2026!',
          UserRole.ADMIN,
        );
        const token = (await concCtx.tokenService.issue(admin.id)).accessToken;

        const manual = await request(server)
          .post('/movies')
          .set('Authorization', `Bearer ${token}`)
          .send({
            title: '  a new hope  ',
            director: 'George Lucas',
            producer: 'Gary Kurtz',
            releaseDate: '1977-05-25',
          })
          .expect(201);

        await request(server)
          .post('/movies')
          .set('Authorization', `Bearer ${token}`)
          .send({
            title: 'A New Hope',
            director: 'George Lucas',
            producer: 'Gary Kurtz',
            releaseDate: '1977-05-25',
          })
          .expect(409);

        await request(server)
          .post('/movies/sync')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);

        expect(concCtx.stores.movies.size).toBe(1);
        const linked = concCtx.stores.movies.get(manual.body.id);
        expect(linked).toBeDefined();
        expect(linked?.swapiUid).toBe('1');
        expect(linked?.title).toBe('A New Hope');
      } finally {
        await concCtx.app.close();
      }
    });
  });
});
