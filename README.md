# Conexa Star Wars Movies API

```text
               ________
          _,.-Y  |  |  Y-._
      .-~"   ||  |  |  |   "-.
      I" ""=="|" !""! "|"[]""|     _____
      L__  [] |..------|:   _[----I" .-{"-.
     I___|  ..| l______|l_ [__L]_[I_/r(=}=-P
    [L______L_[________]______j~  '-=c_]/=-^
     \_I_j.--.\==I|I==_/.--L_]
       [_((==)[`-----"](==)j
          I--I"~~"""~~"I--I
          |[]|         |[]|
          l__j         l__j
          |!!|         |!!|
          |..|         |..|
          ([])         ([])
          ]--[         ]--[
          [_L]         [_L]  -Row  (the Ascii-Wizard of Oz)
         /|..|\       /|..|\
        `=}--{='     `=}--{='
       .-^--r-^-.   .-^--r-^-.
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
```

NestJS API for managing Star Wars movies synced from [swapi.tech](https://www.swapi.tech/), backed by PostgreSQL and TypeORM with JWT authentication, role-based access control (`REGULAR` and `ADMIN`), filtering & sorting, rate limiting, HTTPS enforcement, structured logging, Swagger docs, and Vitest tests.

## Architecture

- **`src/config/`**: Zod environment validation (`env.schema.ts`).
- **`src/database/`**: TypeORM `DataSource`, SQL migrations, and the admin seed script (`seed.ts`).
- **`src/users/`**: `User` entity (`REGULAR` and `ADMIN`), user queries, and unique-email conflict handling (PostgreSQL `23505` returns HTTP `409`).
- **`src/auth/`**: Default-deny JWT auth using `@nestjs/authentication` (scrypt `PasswordHasher`, `JwtBearerProvider`, and `TokenService`). Public signup always creates a `REGULAR` user.
- **`src/security/`**: HTTPS enforcement middleware (`308` redirect for `GET`/`HEAD`, `426` for other methods) and per-user/per-IP rate limiting via `@nestjs/throttler`.
- **`src/swapi/`**: HTTP client for `GET https://www.swapi.tech/api/films` with retries, timeouts, and Zod payload validation.
- **`src/movies/`**: `Movie` entity, `MoviePolicy` (`@nestjs/authorization`), CRUD endpoints, SWAPI upsert sync (`POST /movies/sync`), and daily cron sync (`MoviesSyncCron`).
- **`src/common/`**: Structured HTTP request logging and `X-Request-Id` correlation middleware (`request-logging.middleware.ts`).
- **`src/health/`**: Public `GET /health` database readiness check (exempt from rate limiting and HTTPS redirects).

## Access control matrix

| Method | Endpoint | Access |
| --- | --- | --- |
| `GET` | `/health` | Public |
| `POST` | `/auth/signup` | Public (creates `REGULAR`) |
| `POST` | `/auth/login` | Public |
| `GET` | `/auth/me` | Any authenticated user |
| `GET` | `/movies` | Public (paginated, filterable & sortable) |
| `GET` | `/movies/:id` | `REGULAR` only (`ADMIN` gets `403`) |
| `POST` | `/movies` | `ADMIN` only |
| `PATCH` | `/movies/:id` | `ADMIN` only |
| `DELETE` | `/movies/:id` | `ADMIN` only |
| `POST` | `/movies/sync` | `ADMIN` only (also runs daily via cron) |

## Local setup (Docker — recommended)

Only Docker is required. The compose stack starts PostgreSQL, runs migrations, seeds the initial admin user, and boots the API on port `3000`.

1. *(Optional)* Copy `.env.example` to `.env` if you want to customize credentials or ports:
   ```bash
   cp .env.example .env
   ```

2. Build and start the full stack:
   ```bash
   docker compose up -d --build
   ```

3. Verify the API is ready:
   - Health check: `http://localhost:3000/health`
   - Swagger UI: `http://localhost:3000/api/docs` (disabled by default in production unless `ENABLE_SWAGGER=true`)

   The container startup automatically seeds the initial admin account using `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME` (defaults: `admin@conexa.local` / `Admin1234!`). In production, `seed.ts` refuses the default password.

4. Stop the stack (add `-v` to also wipe the Postgres volume):
   ```bash
   docker compose down
   ```

### Alternative: run the API locally with Node.js

If you want hot-reload development outside Docker:

```bash
cp .env.example .env
npm install
docker compose up -d postgres
npm run migration:run
npm run seed
npm run start:dev
```

## Quick API walkthrough

All endpoints can be tested interactively in Swagger UI (`http://localhost:3000/api/docs` — click **Authorize** and paste your JWT), or via `curl`:

1. **Log in as the seeded `ADMIN`** (the catalog starts empty until synced or created):
   ```bash
   ADMIN_TOKEN=$(curl -s -X POST http://localhost:3000/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email":"admin@conexa.local","password":"Admin1234!"}' | node -pe "JSON.parse(fs.readFileSync(0,'utf8')).accessToken")
   ```

2. **Sync Star Wars films from `swapi.tech` (`ADMIN` only):**
   ```bash
   curl -s -X POST http://localhost:3000/movies/sync \
     -H "Authorization: Bearer $ADMIN_TOKEN"
   ```

3. **List, filter, and sort movies publicly:**
   ```bash
   curl -s "http://localhost:3000/movies?page=1&limit=10"
   curl -s "http://localhost:3000/movies?search=hope&sortBy=title&order=desc"
   curl -s "http://localhost:3000/movies?director=Lucas&episodeId=4"
   ```

4. **Sign up as a `REGULAR` user and fetch movie details (`REGULAR` only — `ADMIN` receives `403`):**
   ```bash
   REGULAR_TOKEN=$(curl -s -X POST http://localhost:3000/auth/signup \
     -H "Content-Type: application/json" \
     -d '{"email":"luke@rebellion.org","name":"Luke Skywalker","password":"MayTheForce2026!"}' | node -pe "JSON.parse(fs.readFileSync(0,'utf8')).accessToken")

   MOVIE_ID=$(curl -s "http://localhost:3000/movies?limit=1" | node -pe "JSON.parse(fs.readFileSync(0,'utf8')).data[0].id")

   curl -s "http://localhost:3000/movies/$MOVIE_ID" \
     -H "Authorization: Bearer $REGULAR_TOKEN"
   ```

To inspect structured request and domain logs while running with Docker:

```bash
docker compose logs -f api
```

## Testing and quality

```bash
npm test          # Unit tests (Vitest)
npm run test:e2e  # E2E and security tests (Vitest + Supertest)
npm run lint      # Type-aware lint (oxlint)
npm run build     # Production build
```

## AI-assisted development (`pstack`)

- **Structured playbooks over free-form generation**: Tasks were broken into small, verifiable iterations—scaffolding the domain and migrations first, then incrementally adding replica-safe cron locking, pagination, SWAPI retry/schema resilience, HTTP security hardening, and Docker packaging.
- **Engineering principles enforced by workflow**: `pstack` playbooks guided boundary validation (Zod env/SWAPI schemas, strict DTO whitelisting), minimal abstractions, and adversarial security/requirement reviews to catch issues like mass assignment, JWT tampering, HTTPS redirect edge cases, and SSL/migration mismatches.
- **Verification-first loop**: Every AI-assisted change was gated against real execution—Vitest unit tests, the Supertest E2E and security audit suite, type-aware linting (`oxlint`), and `nest build`—with human review steering architecture and scope decisions.
