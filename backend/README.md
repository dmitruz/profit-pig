# backend (Node.js API)

Planned: main application API (`/api/v1`) — auth, farms and farm-level access control,
production/expense/sales records, import orchestration, scenarios. Calls the `analytics`
service for every KPI and scenario calculation; does not re-implement formulas.

Open decisions (from Architecture.md §15): Express vs NestJS, Prisma vs other MySQL access layer,
session/auth strategy.
