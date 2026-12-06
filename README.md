# PROFIT Pig

Pig-farm (sow-to-weaner) profitability and decision-intelligence app, a module of **PROFIT by Kerdava**.
This repository is a working prototype; it is planned to move into the `kerdava-hq` organisation later.

Design documents (architecture, KPI definitions, database schema) live in the PROFIT docs repository;
see [docs/README.md](docs/README.md).

## Stack

| Part | Tech | Folder | Status |
|---|---|---|---|
| Frontend | React + TypeScript (Vite) | `frontend/` | planned |
| Main API | Node.js (Express or NestJS) | `backend/` | planned |
| Database | MySQL 8 | `docker-compose.yml` | local dev ready |
| Analytics | Python 3.11+ (KPI formulas, import validation, scenarios) | `analytics/` | **in progress** |

Each business formula has exactly one implementation, in `analytics/`. The API calls it; the frontend only displays results.

## Quick start

```bash
# database
cp .env.example .env
docker compose up -d mysql

# analytics
cd analytics
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
pytest
```

## Roadmap (MVP)

1. [x] Monorepo skeleton, local MySQL, CI
2. [x] Analytics: production & financial KPIs, reconciliation checks, what-if formulas, Excel importers
3. [ ] MySQL schema & migrations (users, farms, access, expenses, sales, weekly production, imports)
4. [ ] Node.js API: auth, farms, farm-level access control
5. [ ] API: production / expenses / sales, `/kpis`, `/economics` (calls analytics)
6. [ ] Excel/CSV import flow: upload -> preview & validation report -> commit
7. [ ] React dashboard: KPI cards with provisional ranges, expense shares, weekly trends
8. [ ] What-if scenarios (feed price, piglet price) with saved scenarios
