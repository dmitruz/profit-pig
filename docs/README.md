# Documentation

Source design documents are maintained in the PROFIT docs repository (`kerdava-hq/PROFIT`, folder `pigs/database`):

- `Architecture.md` — system architecture, components, data flows, API boundaries
- `Kpi_definition.md` — KPI formulas, 2025 reference results, reconciliation rules, scenario formulas
- `Schema.md` — logical MySQL schema

## Known data findings (2025 source files)

Found by the analytics importers (`analytics/tests`):

- `2025_sow_piglet_production.xlsx`: weekly rows sum to **2 872** piglets sold and **2 971** weaned,
  while the period/annual total rows say **2 678** and **2 977**. 9 period/annual total mismatches,
  all in "Piglets Sold" and "Piglets Weaned". The KPI document uses the annual totals.
- `expenditures.xlsx`: January items add up to 9 766 but the SUM row says 9 765 (annual 128 071 vs 128 070);
  August has one unlabelled 75 EUR row; September has no veterinarian or utilisation rows.
- Allocated feed per piglet sold: 293 094 / 2 678 = 109.4451, rounds to 109.45 (docs show 109.44).
