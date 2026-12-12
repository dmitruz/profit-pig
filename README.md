# PROFIT Pig

**Profitability and decision support for sow-to-weaner pig farms.** A module of **PROFIT by Kerdava**.

A farmer enters what happened in the herd each week, plus monthly costs and sales. PROFIT Pig turns that into
herd KPIs compared with target ranges, the money result (including the cost and price of each sold piglet),
and a short, prioritised list of what to look at first.

- Web app: https://profit-pig-web.onrender.com (free Render plan: the first request after idle takes 1–2 minutes)
- API: https://profit-pig-api.onrender.com/api/v1/health

This repository is a working prototype. It is planned to move into the `kerdava-hq` organisation later.

## Who it is for and what it answers

One farmer, one farm. No shared access: each account owns exactly one farm and sees only its data.

| The farmer enters | How often | The app answers |
|---|---|---|
| Weekly records: inseminations, farrowings, piglets born / weaned / sold, deaths, sow count | Weekly | Is my herd productive? (PSY, litter size, losses, farrowing rate) |
| Expenses by category (feed, labour, vet, electricity, ...) | Monthly | Where does the money go? |
| Sales: piglets, cull sows | Per batch | Do I earn money? What does a piglet cost me, and what do I sell it for? |
| Optional: Excel/CSV import, feed and semen usage | As needed | What if feed or piglet prices change? |

## Architecture

```mermaid
flowchart LR
    farmer([Farmer's browser]) -->|HTTPS| web

    subgraph render[Render, Frankfurt]
        web["apps/web<br/>Next.js server<br/>(pages + BFF proxy)"]
        api["apps/api<br/>NestJS + Fastify"]
        worker["workers/intelligence<br/>Python profit_analytics"]
        db[(PostgreSQL 17)]
    end

    web -->|"/api/v1 + Bearer JWT"| api
    api -->|Prisma| db
    api -->|"subprocess, JSON over stdin/stdout"| worker
```

- **Web (`apps/web`)** renders the pages and acts as a backend-for-frontend: it keeps the API token in an
  httpOnly cookie and forwards `/api/backend/*` to the API. The browser never sees the token, and the API needs no CORS.
- **API (`apps/api`)** owns users, farms, data entry, imports and access control (JWT, farm-scoped guard).
  It loads the data for a period from PostgreSQL and asks the worker to calculate.
- **Intelligence worker (`workers/intelligence`)** holds every business formula: KPIs, reconciliation checks,
  what-if scenarios, rule-based recommendations, Excel/CSV parsing. It is a Python package called as a CLI
  (JSON in, JSON out), packed into the same Docker image as the API.
- **Rule: each formula has exactly one implementation, in the worker.** The API passes data through; the web app only displays results.

A typical request, "show me 2025":

1. The browser asks the web server for `/api/backend/farms/1/recommendations?from=...&to=...`.
2. The web server adds the token and calls the API.
3. The API checks the farm belongs to the user, reads weekly records, expenses, sales and benchmark ranges for the period, and sends them to the worker.
4. The worker returns KPIs (value, unit, formula, data-quality status, target range), reconciliation warnings and recommendations.
5. The web app shows money, recommendations, KPI cards and expense shares.

## Tech stack

Follows the accepted PROFIT stack (`kerdava-hq/PROFIT` → `docs/engineering/technology-stack.md`).

| Part | Technologies |
|---|---|
| Web | Next.js 16 (App Router), React 19, TypeScript, TanStack Query, Tailwind CSS 4 |
| API | NestJS 12 on Fastify, TypeScript, Prisma 7 (`@prisma/adapter-pg`), Zod validation, JWT auth (scrypt password hashing) |
| Database | PostgreSQL 17 |
| Intelligence | Python 3.11+, standard library + `openpyxl` for Excel |
| Tests | Vitest + Testing Library (web), Vitest + Supertest e2e on a real PostgreSQL (API), pytest (worker) |
| CI | GitHub Actions: one workflow each for web, API and worker |
| Hosting | Render Blueprint (`render.yaml`): Docker API, Node web, managed PostgreSQL |
| Observability | JSON logs with a request id (`x-request-id`), `/health/live` and `/health/ready` (database + worker) |

## Repository layout

```
apps/
  web/                    Next.js farmer app (pages, BFF proxy, KPI cards, data entry)
  api/                    NestJS API
    prisma/               schema, migrations, seed (expense categories, benchmark ranges)
    src/                  auth, farms, production, finance, sales, feed, semen, imports,
                          analytics (kpis, economics, recommendations, simulations),
                          scenarios, benchmarks, health, observability
    test/                 e2e tests (Vitest + Supertest, real database)
workers/
  intelligence/           Python package profit_analytics
    profit_analytics/     kpis/, importers/, reconciliation, scenarios, recommendations, cli
    tests/                pytest, including the 2025 Danish reference farm
packages/contracts/       planned: shared TypeScript/Zod contracts
docs/                     stack decision, data findings, Render deploy guide
render.yaml               Render Blueprint
docker-compose.yml        local PostgreSQL
```

## Data model

PostgreSQL tables (Prisma models): `User`, `Farm`, `UserFarmAccess`, `WeeklyProduction` (one row per ISO week),
`ExpenseCategory`, `Expense`, `Sale`, `FeedUsage`, `SemenUsage`, `Import`, `Scenario`, `Benchmark`.
Money is stored as `DECIMAL` and travels as decimal strings, never as floating point.

## API overview

All routes are under `/api/v1` and need a JWT unless noted.

| Area | Routes |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login` (public), `GET /auth/me` |
| Farm | `GET /farms`, `POST /farms`, `GET /farms/:farmId` |
| Weekly records | `GET/PUT/DELETE /farms/:farmId/production/weekly/:isoYear/:isoWeek` |
| Money | `/farms/:farmId/expenses`, `/farms/:farmId/sales`, `GET /expense-categories` |
| Inputs | `/farms/:farmId/feed-usage`, `/farms/:farmId/semen-usage` |
| Import | `POST /farms/:farmId/imports` (Excel/CSV upload → preview), `POST .../imports/:importId/commit` |
| Insights | `GET /farms/:farmId/kpis`, `/economics`, `/recommendations`, `POST /simulations`, `/scenarios` |
| Reference | `GET /benchmarks` |
| Health | `GET /health`, `/health/live`, `/health/ready` (public) |

## Run locally

Requirements: Node 22, Python 3.11+, Docker (or a local PostgreSQL 17).

```bash
# 1. database
cp .env.example .env
docker compose up -d postgres

# 2. intelligence worker
cd workers/intelligence
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]" && pytest
cd ../..

# 3. API on :3000 (see apps/api/README.md for the env vars)
cd apps/api
npx -y npm@11 ci
npx prisma migrate deploy && npx prisma db seed
npm run start:dev
cd ../..

# 4. web app
cd apps/web
cp .env.example .env.local        # API_URL=http://localhost:3000
npx -y npm@11 ci
npm run dev                        # opens on the next free port, e.g. :3001
```

npm 10 crashes on install in this repo (arborist), so installs use `npx -y npm@11`.

## Deploy

`render.yaml` creates the database, the API (Docker, runs migrations and seed on start) and the web app.
Pushes to `main` redeploy whichever part changed. Step-by-step guide: [docs/deploy-render.md](docs/deploy-render.md).
Free-plan limits: services sleep after 15 minutes idle, and the free database expires after 30 days.

## Status

Done: auth and farms, weekly/expense/sales entry, Excel and CSV import (API), KPIs and economics, what-if scenarios,
rule-based recommendations with provisional benchmark ranges, observability, Render deploy, farmer web app.

Next:

- Annualise per-sow-per-year KPIs in the worker for periods shorter than a year (today the web app waits for a full year).
- Web screens for import, what-if scenarios and weekly trend charts.
- Verify the benchmark ranges (they are provisional working targets).
- Move to `kerdava-hq` and a paid database before real farm data goes in.

## Documentation

Design documents (architecture, KPI definitions, schema) live in `kerdava-hq/PROFIT` under `pigs/database`.
See [docs/README.md](docs/README.md) for the stack decision and known data findings, and each app's own README for details.
