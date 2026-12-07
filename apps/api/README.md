# apps/api — PROFIT Pig API

**NestJS 12 (Fastify adapter) + Prisma 7 + PostgreSQL**, per PROFIT `docs/engineering/technology-stack.md`.
All routes are under `/api/v1`.

## Endpoints (so far)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | public | API + database check |
| POST | `/auth/register` | public | Create user, returns `{ user, accessToken }` |
| POST | `/auth/login` | public | Returns `{ user, accessToken }` |
| GET | `/auth/me` | bearer | Current user |
| GET | `/farms` | bearer | Farms the user can access, with role |
| POST | `/farms` | bearer | Create farm; creator becomes `owner` |
| GET | `/farms/:farmId` | bearer + farm access | Farm details (404 if no access) |
| GET | `/expense-categories` | bearer | Active expense categories |
| GET | `/farms/:farmId/production/weekly?year=` | farm access | Weekly production rows |
| PUT | `/farms/:farmId/production/weekly/:isoYear/:isoWeek` | owner/manager | Upsert one ISO week (idempotent) |
| DELETE | `/farms/:farmId/production/weekly/:isoYear/:isoWeek` | owner/manager | Delete a week |
| GET | `/farms/:farmId/expenses?from=&to=&category=` | farm access | Expenses |
| POST / PATCH / DELETE | `/farms/:farmId/expenses[/:expenseId]` | owner/manager | Create / update / delete expense |
| GET | `/farms/:farmId/sales?from=&to=&category=` | farm access | Sales, with quantity × price warnings |
| POST / PATCH / DELETE | `/farms/:farmId/sales[/:saleId]` | owner/manager | Create / update / delete sale |

## Key decisions

- **Tenant isolation:** every farm-scoped route goes through `FarmAccessGuard`, which checks `user_farm_access`
  for the authenticated user. Farms you cannot access return 404 (existence is not revealed).
- **Passwords:** Node's built-in `scrypt` (N=2^17, r=8, p=1) — no native add-on to compile on Windows.
- **Ids:** PostgreSQL `bigint`, exposed as strings in JSON.
- **Money:** decimal strings in JSON (`"5661.00"`), `Decimal` in the database; never binary floats.
- **Roles:** reads for every role with farm access; writes for `owner` and `manager` only.
- **Source data is never altered:** mismatches (e.g. quantity × price vs total) are returned as `warnings`.
- **Validation:** Zod schemas + Nest's `StandardSchemaValidationPipe`; env vars validated at startup.
- **Tests:** Vitest + Supertest (NestJS 12 default; the PROFIT stack doc names Jest, Vitest is also its web test runner).

## Run locally

```bash
# from repo root: start PostgreSQL
docker compose up -d postgres

cd apps/api
cp .env.example .env          # set JWT_SECRET
npm install                   # also generates the Prisma client
npx prisma migrate dev        # apply migrations
npx prisma db seed            # expense categories
npm run start:dev             # http://localhost:3000/api/v1/health
```

## Tests

```bash
npm test                      # unit
# e2e needs a separate database whose name ends in _test (tables are truncated):
DATABASE_URL=postgresql://profit:change-me@localhost:5432/profit_pig_test npx prisma migrate deploy
DATABASE_URL=postgresql://profit:change-me@localhost:5432/profit_pig_test npm run test:e2e
```
