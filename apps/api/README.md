# apps/api — PROFIT Pig API

**NestJS 12 (Fastify adapter) + Prisma 7 + PostgreSQL**, per PROFIT `docs/engineering/technology-stack.md`.
All routes are under `/api/v1`.

## Endpoints (so far)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | public | API + database check |
| GET | `/health/live` | public | Liveness: process is up (no dependencies) |
| GET | `/health/ready` | public | Readiness: database + intelligence worker (Render health check) |
| POST | `/auth/register` | public | Create user, returns `{ user, accessToken }` |
| POST | `/auth/login` | public | Returns `{ user, accessToken }` |
| GET | `/auth/me` | bearer | Current user |
| GET | `/farms` | bearer | Farms the user can access, with role |
| POST | `/farms` | bearer | Create farm; creator becomes `owner` |
| GET | `/farms/:farmId` | bearer + farm access | Farm details (404 if no access) |
| GET | `/farms/:farmId/members` | farm access | Members and roles |
| POST | `/farms/:farmId/members` | owner | Add a registered user by email as `manager`, `analyst` or `viewer` |
| PATCH | `/farms/:farmId/members/:userId` | owner | Change a member's role (not the owner's, not your own) |
| DELETE | `/farms/:farmId/members/:userId` | owner, or the member themselves | Remove a member / leave the farm |
| POST | `/farms/:farmId/invitations` | owner | Invite an email as `manager`, `analyst` or `viewer`; emails a single-use link (7 days) |
| GET | `/farms/:farmId/invitations` | owner | Pending invitations |
| DELETE | `/farms/:farmId/invitations/:invitationId` | owner | Revoke a pending invitation |
| POST | `/invitations/preview` | public | `{token}` → farm, role, inviter (before sign-in) |
| POST | `/invitations/accept` | bearer | `{token}` → join the farm; the signed-in email must be the invited one |
| GET | `/expense-categories` | bearer | Active expense categories |
| GET | `/farms/:farmId/production/weekly?year=` | farm access | Weekly production rows |
| PUT | `/farms/:farmId/production/weekly/:isoYear/:isoWeek` | owner/manager | Upsert one ISO week (idempotent) |
| DELETE | `/farms/:farmId/production/weekly/:isoYear/:isoWeek` | owner/manager | Delete a week |
| GET | `/farms/:farmId/expenses?from=&to=&category=` | farm access | Expenses |
| POST / PATCH / DELETE | `/farms/:farmId/expenses[/:expenseId]` | owner/manager | Create / update / delete expense |
| GET | `/farms/:farmId/sales?from=&to=&category=` | farm access | Sales, with quantity × price warnings |
| POST / PATCH / DELETE | `/farms/:farmId/sales[/:saleId]` | owner/manager | Create / update / delete sale |
| GET / POST / PATCH / DELETE | `/farms/:farmId/feed-usage[/:feedUsageId]` | read: farm access, write: owner/manager | Feed consumption per period (kg 3 decimals, optional cost) |
| GET / POST / PATCH / DELETE | `/farms/:farmId/semen-usage[/:semenUsageId]` | read: farm access, write: owner/manager | Semen doses ordered/used per ISO week, with wasted doses and price warnings |
| GET | `/farms/:farmId/kpis?from=&to=` | farm access | Production KPIs + reconciliation warnings |
| GET | `/farms/:farmId/economics?from=&to=` | farm access | Financial KPIs (revenue, expenses, surplus, cost per piglet, shares) |
| GET | `/farms/:farmId/recommendations?from=&to=` | farm access | Prioritised rule-based recommendations, each with its KPI, range and potential |
| GET | `/benchmarks?countryCode=&farmType=&kpiCode=&includeRetired=` | signed in | Benchmark ranges (reference data) |
| POST | `/farms/:farmId/imports?kind=weekly_production` or `?kind=expenses&year=2025` | owner/manager | Upload `.xlsx` or UTF-8 `.csv` (multipart `file`, ≤5 MB) → validation preview. CSV weekly files may pass `&year=` for rows with `iso_week` only |
| GET | `/farms/:farmId/imports[/:importId]` | farm access | Import history / report with issues and preview |
| POST | `/farms/:farmId/imports/:importId/commit` | owner/manager | Write validated records (one transaction) |
| GET | `/farms/:farmId/scenarios[/:scenarioId]` | farm access | Saved scenarios (detail includes the baseline used) |
| POST | `/farms/:farmId/scenarios` | owner/manager/analyst | Calculate and save a what-if scenario (`name` + simulation body) |
| DELETE | `/farms/:farmId/scenarios/:scenarioId` | creator, owner or manager | Delete a saved scenario |
| POST | `/farms/:farmId/simulations` | farm access | What-if: `feed_price_change` (`changePct`) or `piglet_price_change` (`changePerPiglet`) |

## Key decisions

- **Tenant isolation:** every farm-scoped route goes through `FarmAccessGuard`, which checks `user_farm_access`
  for the authenticated user. Farms you cannot access return 404 (existence is not revealed).
- **Passwords:** Node's built-in `scrypt` (N=2^17, r=8, p=1) — no native add-on to compile on Windows.
- **Ids:** PostgreSQL `bigint`, exposed as strings in JSON.
- **Money:** decimal strings in JSON (`"5661.00"`), `Decimal` in the database; never binary floats.
- **Roles:** reads for every role with farm access; writes for `owner` and `manager` only.
- **Calculations:** the API aggregates stored records and sends them to the Python worker
  (`python -m profit_analytics.cli`, JSON over stdin/stdout). No formula is implemented in TypeScript.
  Responses include the `inputs` and `formulaVersion` used, for traceability. This synchronous call is an
  MVP transport; the PROFIT stack moves it to an SQS worker later.
- **Feed scope:** allocated feed per piglet uses all feed rows (whole farm, never FCR); feed cost per kg
  uses only rows that carry a cost, so cost and quantity cover the same feed.
- **Benchmarks:** the `benchmarks` table is the only source of comparison ranges; the API sends the
  applicable rows to the worker. Per KPI it picks country-specific over generic (`country_code` NULL),
  verified over provisional, then the newest. Seeded rows are the provisional working ranges from
  Kpi_definition.md §5 and are labelled as such; a `verified` row must have a `source_url` (DB check).
- **Recommendations:** transparent rules in the worker (`profit_analytics.recommendations`), no ML. KPI outside
  its range (priority by relative gap), semen wastage ≥10 %, negative operating margin, feed share > 60 %
  (rule of thumb), plus data-quality items (reconciliation gaps, estimated sow inventory, missing inputs).
- **Observability:** every request gets an id (`x-request-id` from the caller if it is safe, otherwise a UUID),
  echoed in the response header and added to every log line written while the request runs (AsyncLocalStorage).
  `LOG_FORMAT=json` writes one JSON object per line: an access line per request (method, route, status,
  duration, user id) and a `worker call` line per Python call (command, duration). Passwords, tokens and
  `authorization` are redacted. Health probes log at `debug`.
- **Invitations:** only the SHA-256 of the token is stored. The link is `APP_URL/invitations/accept#token=…`
  (fragment: never sent to a server or logged) and the API takes the token in the body, not the URL.
  Inviting the same email again revokes the earlier link. With `MAIL_TRANSPORT=log`, or when sending fails,
  the API returns `acceptUrl` to the owner to share by hand. Email uses `@nestjs/mail` (SMTP, Resend or SES).
- **Missing is not zero:** no weeks or no sales in the period give `null` inputs and `missing_input` KPIs.
- **Imports (Architecture.md §4):** upload → file signature check (not just the extension) → Python parser
  builds records + issues → user reviews → commit. Nothing touches farm data before commit. Errors block the
  commit, warnings do not. Every imported row stores `sourceImportId`. A file already committed (same SHA-256)
  is refused. Files are stored under `UPLOAD_DIR/<farmId>/<sha256>.<xlsx|csv>`.
  CSV files are flat tables (one header row); the accepted columns are documented in
  `workers/intelligence/profit_analytics/importers/csv_tabular.py`. Columns absent from a CSV keep their stored values.
- **Source data is never altered:** mismatches (e.g. quantity × price vs total) are returned as `warnings`.
- **Validation:** Zod schemas + Nest's `StandardSchemaValidationPipe`; env vars validated at startup.
- **Tests:** Vitest + Supertest (NestJS 12 default; the PROFIT stack doc names Jest, Vitest is also its web test runner).

## Run locally

```bash
# from repo root: start PostgreSQL
docker compose up -d postgres

cd apps/api
cp .env.example .env          # set JWT_SECRET and INTELLIGENCE_PYTHON
pip install -e ../../workers/intelligence   # into the python INTELLIGENCE_PYTHON points to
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
