# workers/intelligence

Authoritative Python implementation of PROFIT Pig business formulas.

| Module | What |
|---|---|
| `profit_analytics/kpis/production.py` | Production KPIs (born/weaned per farrowing, mortality, PSY, ...) |
| `profit_analytics/kpis/financial.py` | Revenue, expenses, operating surplus/margin, cost per piglet, expense shares |
| `profit_analytics/reconciliation.py` | Pre-weaning / weaner balance, total checks (warn, never modify data) |
| `profit_analytics/scenarios.py` | What-if: feed price, piglet price, mortality survivors |
| `profit_analytics/importers/` | Excel and CSV parsers returning records + validation issues (preview before commit) |

Rules: money is `Decimal`; missing values are `None`, never zero; every KPI carries
`formula_version`, `data_quality_status`, `source_fields`, and notes.

```bash
pip install -e ".[dev]"
pytest
```

Test fixtures in `tests/fixtures/` are the 2025 regression dataset.
