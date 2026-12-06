# apps/api (NestJS)

Planned: main application API (`/api/v1`) on **NestJS + Fastify adapter + Prisma + PostgreSQL**
(per PROFIT `docs/engineering/technology-stack.md`).

Modules: identity (auth), farm (farms + farm access), production, finance (expenses), sales,
imports, scenarios, performance (KPIs). Every KPI and scenario calculation is delegated to
`workers/intelligence`; the API never re-implements formulas.

Tests: Jest + Supertest (+ Testcontainers for PostgreSQL).
