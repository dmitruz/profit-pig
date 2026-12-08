"""Rule-based recommendations on the Danish 2025 case and edge cases."""

import json
from decimal import Decimal

from profit_analytics.cli import run
from profit_analytics.kpis import FinancialInputs, ProductionTotals, financial_kpis, production_kpis
from profit_analytics.kpis.production import PROVISIONAL_RANGES
from profit_analytics.recommendations import Benchmark, Priority, recommend
from profit_analytics.reconciliation import pre_weaning_balance

from .test_kpis_2025 import TOTALS_2025

D = Decimal
BENCHMARKS = {code: Benchmark(lower=lo, upper=hi) for code, (lo, hi) in PROVISIONAL_RANGES.items()}


def _recs(totals=TOTALS_2025, benchmarks=BENCHMARKS, kpis=None, issues=(), **kw):
    ranges = {c: b.range for c, b in benchmarks.items() if b.range}
    kpis = production_kpis(totals, ranges) if kpis is None else kpis
    return {r.code: r for r in recommend(kpis=kpis, issues=list(issues), totals=totals,
                                         benchmarks=benchmarks, **kw)}


def test_2025_mortality_above_range_is_high_priority_with_potential():
    recs = _recs()
    pre = recs["pre_weaning_mortality_pct.above_range"]
    # 18.95% vs upper 14% -> 35.36% above the bound
    assert pre.priority is Priority.HIGH
    assert pre.potential["gap_pct"] == D("35.36")
    # 689 - 3635 * 14% = 180.1 -> 180 more piglets weaned at the top of the range
    assert pre.potential["additional_piglets_weaned"] == 180
    assert "provisional" in pre.message
    wea = recs["weaner_mortality_pct.above_range"]
    assert wea.priority is Priority.HIGH
    assert wea.potential["additional_piglets_sold"] == 193  # 313 - 2977 * 4% = 193.92


def test_2025_kpis_within_range_give_no_recommendation():
    recs = _recs()
    for code in ("born_per_farrowing", "weaned_per_farrowing", "psy", "farrowings_per_sow_year"):
        assert f"{code}.below_range" not in recs
    # sow mortality 6.00 equals the upper bound: not above it
    assert "sow_mortality_pct.above_range" not in recs
    # above the range for a higher-is-better KPI is good, not a problem
    assert "farrowings_to_inseminations_pct.below_range" not in recs


def test_estimated_inventory_is_flagged_and_high_comes_first():
    ordered = list(_recs().values())
    assert "data_quality.sow_inventory_estimate" in {r.code for r in ordered}
    prios = [r.priority for r in ordered]
    assert prios == sorted(prios, key=["high", "medium", "low"].index)  # type: ignore[arg-type]


def test_shortfall_priority_scales_with_gap():
    totals = ProductionTotals(farrowings=100, piglets_born=1200)  # 12.00 vs lower 14 -> 14.29% short
    assert _recs(totals)["born_per_farrowing.below_range"].priority is Priority.HIGH
    totals = ProductionTotals(farrowings=100, piglets_born=1380)  # 13.80 -> 1.43% short
    assert _recs(totals)["born_per_farrowing.below_range"].priority is Priority.LOW


def test_no_benchmark_no_kpi_rule():
    recs = _recs(benchmarks={})
    assert not [c for c in recs if c.endswith("_range")]


def test_verified_benchmark_has_no_provisional_note():
    b = {"pre_weaning_mortality_pct": Benchmark(lower=D(10), upper=D(14), status="verified")}
    assert "provisional" not in _recs(benchmarks=b)["pre_weaning_mortality_pct.above_range"].message


def test_reconciliation_issue_becomes_data_quality_item():
    issue = pre_weaning_balance(3635, 689, 2977)
    assert issue is not None
    rec = _recs(issues=[issue])["data_quality.pre_weaning_balance"]
    assert rec.priority is Priority.MEDIUM
    assert rec.potential["difference"] == 31


def test_negative_margin_and_feed_share():
    fin = FinancialInputs(piglet_sales_revenue=D(100000), sow_sales_revenue=D(0), other_revenue=D(0),
                          expenses_by_category={"feed": D(90000), "labour": D(20000)}, piglets_sold=2000)
    kpis = production_kpis(TOTALS_2025) + financial_kpis(fin)
    recs = _recs(kpis=kpis)
    neg = recs["operating_margin_pct.negative"]
    assert neg.priority is Priority.HIGH
    assert neg.potential["price_gap_per_piglet"] == D("5.00")  # 55.00 cost vs 50.00 price
    assert recs["expense_share_pct.feed.high"].kpi_value == D("81.82")
    assert "expense_share_pct.feed.high" not in _recs(kpis=kpis, feed_share_alert_pct=D(90))


def test_cli_recommend_requires_benchmarks_and_uses_them():
    production = {"farrowings": 238, "piglets_born": 3635, "dead_piglets_0_8": 689, "piglets_weaned": 2977}
    res, code = run(json.dumps({"command": "recommend", "production": production}))
    assert code == 2 and "benchmarks" in res["error"]

    req = {
        "command": "recommend",
        "production": production,
        "semen": {"doses_ordered": 300, "doses_used": 240, "semen_cost": "1500.00", "currency": "EUR"},
        "benchmarks": {"pre_weaning_mortality_pct": {"lower": "10", "upper": "20", "status": "provisional"}},
    }
    res, code = run(json.dumps(req))
    assert code == 0, res
    codes = [r["code"] for r in res["recommendations"]]
    assert "pre_weaning_mortality_pct.above_range" not in codes  # 18.95 within the passed 10-20 range
    semen = next(r for r in res["recommendations"] if r["code"] == "semen_wastage_pct.high")
    assert semen["priority"] == "high"  # 20% wasted
    assert semen["potential"] == {"doses_wasted": 60, "wasted_cost": "300.00", "currency": "EUR"}
    kpis = {k["code"]: k for k in res["kpis"]}
    assert kpis["pre_weaning_mortality_pct"]["benchmark_range"] == ["10", "20"]
    assert kpis["psy"]["benchmark_range"] is None  # not passed -> no range, no fallback


def test_cli_kpis_without_benchmarks_keeps_library_defaults():
    res, _ = run(json.dumps({"command": "kpis", "production": {"farrowings": 238, "piglets_born": 3635}}))
    k = {x["code"]: x for x in res["kpis"]}
    assert k["born_per_farrowing"]["benchmark_range"] == ["14", "16"]
