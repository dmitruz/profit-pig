"""Production KPIs for sow-to-weaner farms (Kpi_definition.md, section 3)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from decimal import Decimal

from ..models import KpiResult
from ._common import ratio_kpi

D = Decimal

# Provisional working ranges (Kpi_definition.md, section 5). NOT verified official benchmarks.
# Fallback for direct library use only: the API always passes the ranges stored in its
# `benchmarks` table, which is the single source of truth there.
PROVISIONAL_RANGES: dict[str, tuple[Decimal, Decimal]] = {
    "born_per_farrowing": (D(14), D(16)),
    "weaned_per_farrowing": (D(12), D(13)),
    "pre_weaning_mortality_pct": (D(10), D(14)),
    "weaner_mortality_pct": (D(2), D(4)),
    "farrowings_per_sow_year": (D("2.3"), D("2.4")),
    "psy": (D(26), D(30)),
    "farrowings_to_inseminations_pct": (D(85), D(90)),
    "sow_mortality_pct": (D(3), D(6)),
}

PERIOD_RATIO_NOTE = "Period-based ratio; numerator and denominator may belong to different cohorts."


@dataclass(frozen=True)
class ProductionTotals:
    """Totals for one reporting period. None means 'not recorded' (never zero)."""

    farrowings: int | None = None
    inseminations: int | None = None
    piglets_born: int | None = None
    dead_piglets_0_8: int | None = None
    piglets_weaned: int | None = None
    dead_weaners_9_35: int | None = None
    piglets_sold: int | None = None
    dead_sows: int | None = None
    culled_sows_sold: int | None = None
    average_sow_inventory: Decimal | int | None = None
    sow_inventory_is_estimate: bool = True
    total_feed_kg: Decimal | int | None = None


BenchmarkRanges = Mapping[str, tuple[Decimal, Decimal]]


def production_kpis(t: ProductionTotals, ranges: BenchmarkRanges | None = None) -> list[KpiResult]:
    """`ranges` maps KPI code -> (lower, upper). None uses PROVISIONAL_RANGES; codes absent from a
    given mapping get no benchmark range."""
    inv_note = (
        ("Approximate sow-inventory denominator; use average breeding-sow inventory when available.",)
        if t.sow_inventory_is_estimate
        else ()
    )
    inv_prov = t.sow_inventory_is_estimate
    r = PROVISIONAL_RANGES if ranges is None else ranges
    return [
        ratio_kpi(
            code="born_per_farrowing",
            label="Born per farrowing",
            numerator=t.piglets_born,
            denominator=t.farrowings,
            unit="piglets",
            formula="piglets_born / farrowings",
            source_fields=("piglets_born", "farrowings"),
            benchmark_range=r.get("born_per_farrowing"),
            notes=("Confirm whether source means total born or born alive.",),
        ),
        ratio_kpi(
            code="weaned_per_farrowing",
            label="Weaned per farrowing",
            numerator=t.piglets_weaned,
            denominator=t.farrowings,
            unit="piglets",
            formula="piglets_weaned / farrowings",
            source_fields=("piglets_weaned", "farrowings"),
            benchmark_range=r.get("weaned_per_farrowing"),
        ),
        ratio_kpi(
            code="pre_weaning_mortality_pct",
            label="Pre-weaning mortality",
            numerator=t.dead_piglets_0_8,
            denominator=t.piglets_born,
            unit="%",
            multiplier=100,
            formula="dead_piglets_0_8 / piglets_born * 100",
            source_fields=("dead_piglets_0_8", "piglets_born"),
            provisional=True,
            benchmark_range=r.get("pre_weaning_mortality_pct"),
            notes=(PERIOD_RATIO_NOTE,),
        ),
        ratio_kpi(
            code="weaner_mortality_pct",
            label="Weaner mortality",
            numerator=t.dead_weaners_9_35,
            denominator=t.piglets_weaned,
            unit="%",
            multiplier=100,
            formula="dead_weaners_9_35 / piglets_weaned * 100",
            source_fields=("dead_weaners_9_35", "piglets_weaned"),
            provisional=True,
            benchmark_range=r.get("weaner_mortality_pct"),
            notes=(PERIOD_RATIO_NOTE,),
        ),
        ratio_kpi(
            code="farrowings_per_sow_year",
            label="Farrowings per sow per year",
            numerator=t.farrowings,
            denominator=t.average_sow_inventory,
            unit="farrowings",
            formula="farrowings / average_sow_inventory",
            source_fields=("farrowings", "average_sow_inventory"),
            provisional=inv_prov,
            benchmark_range=r.get("farrowings_per_sow_year"),
            notes=inv_note,
        ),
        ratio_kpi(
            code="psy",
            label="Piglets sold per sow per year (PSY)",
            numerator=t.piglets_sold,
            denominator=t.average_sow_inventory,
            unit="piglets",
            formula="piglets_sold / average_sow_inventory",
            source_fields=("piglets_sold", "average_sow_inventory"),
            provisional=inv_prov,
            benchmark_range=r.get("psy"),
            notes=inv_note,
        ),
        ratio_kpi(
            code="farrowings_to_inseminations_pct",
            label="Farrowings-to-inseminations ratio",
            numerator=t.farrowings,
            denominator=t.inseminations,
            unit="%",
            multiplier=100,
            formula="farrowings / inseminations * 100",
            source_fields=("farrowings", "inseminations"),
            provisional=True,
            benchmark_range=r.get("farrowings_to_inseminations_pct"),
            notes=("Annual ratio only; not a true farrowing or conception rate.",),
        ),
        ratio_kpi(
            code="sow_mortality_pct",
            label="Sow mortality",
            numerator=t.dead_sows,
            denominator=t.average_sow_inventory,
            unit="%",
            multiplier=100,
            formula="dead_sows / average_sow_inventory * 100",
            source_fields=("dead_sows", "average_sow_inventory"),
            provisional=inv_prov,
            benchmark_range=r.get("sow_mortality_pct"),
            notes=inv_note,
        ),
        ratio_kpi(
            code="cull_sows_sold_per_100_sows",
            label="Cull sows sold per 100 sows",
            numerator=t.culled_sows_sold,
            denominator=t.average_sow_inventory,
            unit="%",
            multiplier=100,
            formula="culled_sows_sold / average_sow_inventory * 100",
            source_fields=("culled_sows_sold", "average_sow_inventory"),
            provisional=inv_prov,
            notes=inv_note + ("Not the replacement rate.",),
        ),
        ratio_kpi(
            code="feed_kg_per_piglet_sold",
            label="Allocated feed use per piglet sold",
            numerator=t.total_feed_kg,
            denominator=t.piglets_sold,
            unit="kg",
            formula="total_feed_kg / piglets_sold",
            source_fields=("total_feed_kg", "piglets_sold"),
            notes=("Whole-farm allocation (sows, boars, growing pigs); not FCR.",),
        ),
    ]
