# PROFIT Pig

Pig-farm (sow-to-weaner) profitability and decision-intelligence app, a module of **PROFIT by Kerdava**.
This repository is a working prototype; it is planned to move into the `kerdava-hq` organisation later.

Design documents (architecture, KPI definitions, database schema) live in the PROFIT docs repository;
see [docs/README.md](docs/README.md).

## Stack

Follows the accepted PROFIT stack (`kerdava-hq/PROFIT` -> `docs/engineering/technology-stack.md`).

| Part | Tech | Folder | Status |
|---|---|---|---|
| Web | Next.js + React + TypeScript, TanStack Query, Tailwind | `apps/web/` | first version: sign-in, data entry, overview |
| API | NestJS (Fastify adapter) + Prisma | `apps/api/` | auth + farms done |
| Database | PostgreSQL 17 | `docker-compose.yml` | local dev ready |
| Intelligence | Python worker: KPI formulas, import validation, scenarios | `workers/intelligence/` | **in progress** |
| Contracts | Shared TS types / Zod schemas | `packages/contracts/` | planned |

Each business formula has exactly one implementation, in `workers/intelligence/`. The API calls it; the web app only displays results.

## Quick start

```bash
# database
cp .env.example .env
docker compose up -d postgres

# intelligence worker
cd workers/intelligence
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
pytest
```

## Deploy

Render Blueprint (`render.yaml`): managed PostgreSQL + Docker API service. Step-by-step guide: [docs/deploy-render.md](docs/deploy-render.md).

## Roadmap (MVP)

1. [x] Monorepo skeleton, local PostgreSQL, CI
2. [x] Intelligence worker: production & financial KPIs, reconciliation checks, what-if formulas, Excel importers
3. [x] Prisma schema & migrations on PostgreSQL (users, farms, access, expenses, sales, weekly production, imports)
4. [x] NestJS API: auth, farms, farm-level access control
5. [x] API: production / expenses / sales, `/kpis`, `/economics` (calls the intelligence worker)
6. [x] Excel and CSV import flow: upload -> preview & validation report -> commit
7. [x] Next.js dashboard: KPI cards with provisional ranges, expense shares, guided data entry (weekly trends and import UI next)
8. [x] What-if scenarios (feed price, piglet price) with saved scenarios
9. [x] Rule-based recommendations; benchmark ranges stored in the database (provisional until verified)
