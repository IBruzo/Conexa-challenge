# Conexa Star Wars Movies API

NestJS backend for managing Star Wars movies synchronized from [swapi.tech](https://www.swapi.tech/), backed by PostgreSQL + TypeORM, JWT authentication, strict RBAC (`REGULAR` vs `ADMIN`), Swagger documentation, and Vitest tests.

## Architecture

- **`src/config/`** — Zod-validated environment configuration (`env.schema.ts`).
- **`src/database/`** — TypeORM `DataSource`, SQL migrations, and an idempotent Admin seeder (`seed.ts`).
- **`src/users/`** — `User` entity (`REGULAR` / `ADMIN`), repository service, and unique-email conflict handling (`23505` → `409`).
- **`src/auth/`** — Fail-closed JWT auth via `@nestjs/authentication` (`PasswordHasher` scrypt timing-safe verification + `JwtBearerProvider` + `TokenService`). Public signup always assigns `REGULAR`.
- **`src/swapi/`** — Boundary client for `GET https://www.swapi.tech/api/films` with timeout and Zod payload validation.
- **`src/movies/`** — `Movie` entity, `MoviePolicy` (`@nestjs/authorization`), CRUD endpoints, idempotent SWAPI upsert sync (`POST /movies/sync`), and daily scheduled cron (`MoviesSyncCron`).
- **`src/health/`** — Public `GET /health` readiness endpoint.

## RBAC Matrix

| Method | Endpoint | Access |
| --- | --- | --- |
| `GET` | `/health` | Public |
| `POST` | `/auth/signup` | Public (creates `REGULAR`) |
| `POST` | `/auth/login` | Public |
| `GET` | `/auth/me` | Any authenticated user |
| `GET` | `/movies` | Public |
| `GET` | `/movies/:id` | **`REGULAR` only** (`ADMIN` receives `403`) |
| `POST` | `/movies` | **`ADMIN` only** |
| `PATCH` | `/movies/:id` | **`ADMIN` only** |
| `DELETE` | `/movies/:id` | **`ADMIN` only** |
| `POST` | `/movies/sync` | **`ADMIN` only** (also runs daily via cron) |

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   ```
   Ensure `JWT_SECRET` is at least 32 characters.

3. **Start PostgreSQL**
   ```bash
   docker compose up -d
   ```

4. **Run migrations & seed default Admin**
   ```bash
   npm run migration:run
   npm run seed
   ```
   Default seeded Admin credentials (configurable in `.env`):
   - Email: `admin@conexa.local`
   - Password: `Admin1234!`

5. **Run the API**
   ```bash
   npm run start:dev
   ```

6. **Explore Swagger API Docs**
   - Open `http://localhost:3000/api/docs`
   - Log in via `POST /auth/login` (as Admin or a newly signed-up Regular user) and paste the `accessToken` into the **Authorize** button.

## Testing & Quality

```bash
npm test          # Unit tests (Vitest)
npm run test:e2e  # E2E tests
npm run lint      # Type-aware lint (oxlint)
npm run build     # Production build
```
