# Conexa Star Wars Movies API

NestJS API for managing Star Wars movies synced from [swapi.tech](https://www.swapi.tech/), backed by PostgreSQL and TypeORM with JWT authentication, role-based access control (`REGULAR` and `ADMIN`), rate limiting, HTTPS enforcement, Swagger docs, and Vitest tests.

## Architecture

- **`src/config/`**: Zod environment validation (`env.schema.ts`).
- **`src/database/`**: TypeORM `DataSource`, SQL migrations, and the admin seed script (`seed.ts`).
- **`src/users/`**: `User` entity (`REGULAR` and `ADMIN`), user queries, and unique-email conflict handling (PostgreSQL `23505` returns HTTP `409`).
- **`src/auth/`**: Default-deny JWT auth using `@nestjs/authentication` (scrypt `PasswordHasher`, `JwtBearerProvider`, and `TokenService`). Public signup always creates a `REGULAR` user.
- **`src/security/`**: HTTPS enforcement middleware (`308` redirect for `GET`/`HEAD`, `426` for other methods) and per-user/per-IP rate limiting via `@nestjs/throttler`.
- **`src/swapi/`**: HTTP client for `GET https://www.swapi.tech/api/films` with retries, timeouts, and Zod payload validation.
- **`src/movies/`**: `Movie` entity, `MoviePolicy` (`@nestjs/authorization`), CRUD endpoints, SWAPI upsert sync (`POST /movies/sync`), and daily cron sync (`MoviesSyncCron`).
- **`src/health/`**: Public `GET /health` database readiness check.

## Access control matrix

| Method | Endpoint | Access |
| --- | --- | --- |
| `GET` | `/health` | Public |
| `POST` | `/auth/signup` | Public (creates `REGULAR`) |
| `POST` | `/auth/login` | Public |
| `GET` | `/auth/me` | Any authenticated user |
| `GET` | `/movies` | Public |
| `GET` | `/movies/:id` | `REGULAR` only (`ADMIN` gets `403`) |
| `POST` | `/movies` | `ADMIN` only |
| `PATCH` | `/movies/:id` | `ADMIN` only |
| `DELETE` | `/movies/:id` | `ADMIN` only |
| `POST` | `/movies/sync` | `ADMIN` only (also runs daily via cron) |

## Local setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Copy the example environment file and set a `JWT_SECRET` of at least 32 characters:
   ```bash
   cp .env.example .env
   ```

3. Start PostgreSQL:
   ```bash
   docker compose up -d
   ```

4. Run migrations and seed the initial admin account:
   ```bash
   npm run migration:run
   npm run seed
   ```
   The seed script reads `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME` from `.env` (defaults: `admin@conexa.local` / `Admin1234!`). In production, `seed.ts` refuses the default password.

5. Start the API:
   ```bash
   npm run start:dev
   ```

6. Open Swagger docs at `http://localhost:3000/api/docs` (disabled by default in production unless `ENABLE_SWAGGER=true`).

## Testing and quality

```bash
npm test          # Unit tests (Vitest)
npm run test:e2e  # E2E and security tests (Vitest + Supertest)
npm run lint      # Type-aware lint (oxlint)
npm run build     # Production build
```
