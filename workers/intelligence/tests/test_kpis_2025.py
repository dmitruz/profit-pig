"""Regression: Danish 2025 case, expected values from Kpi_definition.md section 4."""

from decimal import Decimal

import pytest

from profit_analytics.kpis import FinancialInputs, ProductionTotals, financial_kpis, production_kpis
from profit_analytics.models import DataQuality

D = Decimal

TOTALS_2025 = ProductionTotals(
    farrowings=238, inseminations=260, piglets_born=3635, dead_piglets_0_8=689,
    piglets_weaned=2977, dead_weaners_9_35=313, piglets_sold=2678, dead_sows=6,
    culled_sows_sold=13, average_sow_inventory=100, sow_inventory_is_estimate=True,
    total_feed_kg=293094,
)


@pytest.mark.parametrize(
    "code, expected",
    [
        ("born_per_farrowing", D("15.27")),
        ("weaned_per_farrowing", D("12.51")),
        ("pre_weaning_mortality_pct", D("18.95")),
        ("weaner_mortality_pct", D("10.51")),
        ("farrowings_per_sow_year", D("2.38")),
        ("psy", D("26.78")),
        ("farrowings_to_inseminations_pct", D("91.54")),
        ("sow_mortality_pct", D("6.00")),
        ("cull_sows_sold_per_100_sows", D("13.00")),
        # 293094 / 2678 = 109.4451 -> 109.45 (ROUND_HALF_UP); docs show the truncated 109.44
        ("feed_kg_per_piglet_sold", D("109.45")),
    ],
)
def test_production_kpis_2025(code, expected):
    kpis = {k.code: k for k in production_kpis(TOTALS_2025)}
    assert kpis[code].value == expected


def test_estimated_inventory_marks_kpis_provisional():
    kpis = {k.code: k for k in production_kpis(TOTALS_2025)}
    assert kpis["psy"].data_quality_status is DataQuality.PROVISIONAL
    assert kpis["born_per_farrowing"].data_quality_status is DataQuality.OK


def test_missing_is_not_zero():
    kpis = {k.code: k for k in production_kpis(ProductionTotals(farrowings=238))}
    assert kpis["born_per_farrowing"].value is None
    assert kpis["born_per_farrowing"].data_quality_status is DataQuality.MISSING_INPUT


def test_zero_denominator_is_not_applicable():
    k = {k.code: k for k in production_kpis(ProductionTotals(farrowings=0, piglets_born=10))}
    assert k["born_per_farrowing"].data_quality_status is DataQuality.NOT_APPLICABLE


def test_financial_kpis_with_expenses_only():
    f = FinancialInputs(expenses_by_category={"feed": D(75616), "labour": D(22350)}, piglets_sold=2678)
    k = {x.code: x for x in financial_kpis(f)}
    assert k["total_expenses"].value == D("97966.00")
    assert k["allocated_cost_per_piglet_sold"].value == D("36.58")
    assert k["total_revenue"].data_quality_status is DataQuality.MISSING_INPUT
    assert k["operating_margin_pct"].value is None
    assert k["expense_share_pct.feed"].value == D("77.19")


def test_financial_kpis_full():
    f = FinancialInputs(piglet_sales_revenue=D(150000), sow_sales_revenue=D(5000), other_revenue=D(0),
                        expenses_by_category={"feed": D(100000), "other": D(25000)}, piglets_sold=2500)
    k = {x.code: x for x in financial_kpis(f)}
    assert k["operating_surplus"].value == D("30000.00")
    assert k["operating_margin_pct"].value == D("19.35")
    assert k["avg_piglet_price"].value == D("60.00")
    assert k["piglet_only_surplus_per_piglet"].value == D("10.00")
