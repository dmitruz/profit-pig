# Documentation

Source design documents are maintained in the PROFIT docs repository (`kerdava-hq/PROFIT`, folder `pigs/database`):

- `Architecture.md` — system architecture, components, data flows, API boundaries
- `Kpi_definition.md` — KPI formulas, 2025 reference results, reconciliation rules, scenario formulas
- `Schema.md` — logical schema (written for MySQL)

## Stack decision (2026-12-06)

The pig documents (`docs/livestock/pigs/database/*`) propose MySQL and Express-or-NestJS. This repo follows the
company-wide accepted stack instead (`docs/engineering/technology-stack.md`): **PostgreSQL, NestJS + Fastify,
Prisma, Next.js, Python worker**. Type mapping for `Schema.md`: `BIGINT UNSIGNED` -> `bigint`/`BigInt`,
`DATETIME` -> `timestamptz`, `TINYINT/SMALLINT UNSIGNED` -> `smallint` + CHECK, JSON -> `jsonb`, `DECIMAL` unchanged.
The pig documents in kerdava-hq/PROFIT should be updated to match.

## Known data findings (2025 source files)

Found by the importers (`workers/intelligence/tests`):

- `2025_sow_piglet_production.xlsx`: weekly rows sum to **2 872** piglets sold and **2 971** weaned,
  while the period/annual total rows say **2 678** and **2 977**. 9 period/annual total mismatches,
  all in "Piglets Sold" and "Piglets Weaned".
  **Confirmed by Dmytro (2026-12-06): the annual/period total rows are correct**; the weekly
  "Piglets Sold" and "Piglets Weaned" values need correcting before weekly data is imported.
  KPIs use the annual totals (2 678 sold, 2 977 weaned).
- `expenditures.xlsx`: January items add up to 9 766 but the SUM row says 9 765 (annual 128 071 vs 128 070);
  August has one unlabelled 75 EUR row; September has no veterinarian or utilisation rows.
- Allocated feed per piglet sold: 293 094 / 2 678 = 109.4451, rounds to 109.45 (docs show 109.44).
