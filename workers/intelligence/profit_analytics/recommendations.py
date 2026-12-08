"""Rule-based recommendations (Architecture.md: "recommendations" module, MVP = transparent rules).

Every recommendation is derived from a KPI that was already calculated, so it carries the KPI value,
the comparison range and the rule that fired. No machine learning, no hidden scores. Ranges marked
provisional are working targets, not verified benchmarks, and the output says so.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from decimal import ROUND_FLOOR, Decimal
from enum import Enum
from typing import Any, Mapping

from .kpis._common import q
from .kpis.production import ProductionTotals
from .models import DataQuality, Issue, KpiResult

D = Decimal


class Priority(str, Enum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


PRIORITY_ORDER = {Priority.HIGH: 0, Priority.MEDIUM: 1, Priority.LOW: 2}

# Direction of "better" for KPIs that have a benchmark range.
HIGHER_IS_BETTER = (
    "born_per_farrowing",
    "weaned_per_farrowing",
    "farrowings_per_sow_year",
    "psy",
    "farrowings_to_inseminations_pct",
)
LOWER_IS_BETTER = ("pre_weaning_mortality_pct", "weaner_mortality_pct", "sow_mortality_pct")

# Relative gap thresholds (% of the range bound) for priority.
# Shortfall below a higher-is-better range: >=10% high, >=3% medium, else low.
# Excess above a lower-is-better range: >=25% high, >=10% medium, else low.
SHORTFALL_THRESHOLDS = (D(10), D(3))
EXCESS_THRESHOLDS = (D(25), D(10))

SEMEN_WASTAGE_THRESHOLDS = (D(20), D(10))  # % of ordered doses: high, medium
FEED_SHARE_ALERT_PCT = D(60)  # rule of thumb, configurable per request

ACTIONS = {
    "pre_weaning_mortality_pct": "Review farrowing-house practice: crushing, colostrum intake, temperature, "
    "cross-fostering and causes of death in the first days.",
    "weaner_mortality_pct": "Review weaner health and environment: weaning weight, diarrhoea, ventilation, "
    "feed transition and vaccination timing.",
    "sow_mortality_pct": "Check causes of sow deaths (lameness, farrowing problems, disease) with the vet.",
    "born_per_farrowing": "Review genetics, gilt management and sow body condition at insemination.",
    "weaned_per_farrowing": "Check pre-weaning losses and the number of functional teats per litter.",
    "farrowings_per_sow_year": "Check non-productive days: weaning-to-service interval and returns to oestrus.",
    "psy": "PSY combines litter size, losses and farrowing frequency; start with the weakest of those KPIs.",
    "farrowings_to_inseminations_pct": "Review heat detection, insemination timing and semen handling.",
}


@dataclass(frozen=True)
class Benchmark:
    lower: Decimal | None
    upper: Decimal | None
    target: Decimal | None = None
    status: str = "provisional"  # provisional | verified
    source: str | None = None

    @property
    def range(self) -> tuple[Decimal, Decimal] | None:
        return None if self.lower is None or self.upper is None else (self.lower, self.upper)


@dataclass(frozen=True)
class Recommendation:
    code: str
    category: str  # production | reproduction | financial | data_quality
    priority: Priority
    title: str
    message: str
    action: str | None = None
    kpi_code: str | None = None
    kpi_value: Decimal | None = None
    benchmark_range: tuple[Decimal, Decimal] | None = None
    benchmark_status: str | None = None
    potential: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["priority"] = self.priority.value
        d["kpi_value"] = None if self.kpi_value is None else str(self.kpi_value)
        d["benchmark_range"] = None if self.benchmark_range is None else [str(v) for v in self.benchmark_range]
        d["potential"] = {k: str(v) if isinstance(v, Decimal) else v for k, v in self.potential.items()}
        return d


def _priority(gap_pct: Decimal, thresholds: tuple[Decimal, Decimal]) -> Priority:
    high, medium = thresholds
    return Priority.HIGH if gap_pct >= high else Priority.MEDIUM if gap_pct >= medium else Priority.LOW


def _floor(v: Decimal) -> int:
    return int(v.to_integral_value(rounding=ROUND_FLOOR))


def _mortality_potential(code: str, upper: Decimal, t: ProductionTotals) -> dict[str, Any]:
    """Animals that would have survived at the upper bound of the range (same period totals)."""
    pairs = {
        "pre_weaning_mortality_pct": (t.dead_piglets_0_8, t.piglets_born, "additional_piglets_weaned"),
        "weaner_mortality_pct": (t.dead_weaners_9_35, t.piglets_weaned, "additional_piglets_sold"),
    }
    if code not in pairs:
        return {}
    dead, base, key = pairs[code]
    if dead is None or base is None:
        return {}
    extra = _floor(D(dead) - D(base) * upper / 100)
    return {key: extra} if extra > 0 else {}


def _fmt(v: Decimal, unit: str) -> str:
    return f"{v}%" if unit == "%" else f"{v} {unit}"


def _benchmark_note(b: Benchmark) -> str:
    return (
        " The comparison range is provisional (a working target, not a verified benchmark)."
        if b.status != "verified"
        else ""
    )


def _kpi_rules(kpis: Mapping[str, KpiResult], benchmarks: Mapping[str, Benchmark],
               totals: ProductionTotals) -> list[Recommendation]:
    out: list[Recommendation] = []
    for code in (*LOWER_IS_BETTER, *HIGHER_IS_BETTER):
        k, b = kpis.get(code), benchmarks.get(code)
        if k is None or k.value is None or b is None or b.range is None:
            continue
        lower, upper = b.range
        if code in LOWER_IS_BETTER and k.value > upper and upper > 0:
            gap = q((k.value - upper) / upper * 100)
            out.append(Recommendation(
                code=f"{code}.above_range",
                category="production",
                priority=_priority(gap, EXCESS_THRESHOLDS),
                title=f"{k.label} is above the target range",
                message=(f"{k.label} is {_fmt(k.value, k.unit)}, above the "
                         f"{lower}-{_fmt(upper, k.unit)} range "
                         f"({gap}% above the upper bound).{_benchmark_note(b)}"),
                action=ACTIONS.get(code),
                kpi_code=code,
                kpi_value=k.value,
                benchmark_range=b.range,
                benchmark_status=b.status,
                potential={"gap_pct": gap, **_mortality_potential(code, upper, totals)},
            ))
        elif code in HIGHER_IS_BETTER and k.value < lower and lower > 0:
            gap = q((lower - k.value) / lower * 100)
            out.append(Recommendation(
                code=f"{code}.below_range",
                category="reproduction" if code == "farrowings_to_inseminations_pct" else "production",
                priority=_priority(gap, SHORTFALL_THRESHOLDS),
                title=f"{k.label} is below the target range",
                message=(f"{k.label} is {_fmt(k.value, k.unit)}, below the "
                         f"{lower}-{_fmt(upper, k.unit)} range "
                         f"({gap}% below the lower bound).{_benchmark_note(b)}"),
                action=ACTIONS.get(code),
                kpi_code=code,
                kpi_value=k.value,
                benchmark_range=b.range,
                benchmark_status=b.status,
                potential={"gap_pct": gap},
            ))
    return out


def _semen_rules(kpis: Mapping[str, KpiResult], doses_ordered: int | None,
                 semen_cost: Decimal | None, currency: str) -> list[Recommendation]:
    k = kpis.get("semen_wastage_pct")
    wasted = kpis.get("semen_doses_wasted")
    if k is None or k.value is None or k.value < SEMEN_WASTAGE_THRESHOLDS[1]:
        return []
    potential: dict[str, Any] = {}
    if wasted is not None and wasted.value is not None:
        potential["doses_wasted"] = int(wasted.value)
        if semen_cost is not None and doses_ordered:
            potential["wasted_cost"] = q(semen_cost / doses_ordered * wasted.value)
            potential["currency"] = currency
    return [Recommendation(
        code="semen_wastage_pct.high",
        category="reproduction",
        priority=Priority.HIGH if k.value >= SEMEN_WASTAGE_THRESHOLDS[0] else Priority.MEDIUM,
        title="Many semen doses are not used",
        message=(f"{k.value}% of ordered semen doses were not used in the period "
                 f"(alert from {SEMEN_WASTAGE_THRESHOLDS[1]}%)."),
        action="Match orders to the weekly service plan and check storage and expiry.",
        kpi_code="semen_wastage_pct",
        kpi_value=k.value,
        potential=potential,
    )]


def _financial_rules(kpis: Mapping[str, KpiResult], feed_share_alert_pct: Decimal) -> list[Recommendation]:
    out: list[Recommendation] = []
    margin = kpis.get("operating_margin_pct")
    if margin is not None and margin.value is not None and margin.value < 0:
        price = kpis.get("avg_piglet_price")
        breakeven = kpis.get("allocated_cost_per_piglet_sold")
        potential: dict[str, Any] = {}
        detail = ""
        if price and breakeven and price.value is not None and breakeven.value is not None:
            potential = {"avg_piglet_price": price.value, "allocated_cost_per_piglet_sold": breakeven.value,
                         "price_gap_per_piglet": breakeven.value - price.value}
            detail = (f" Average piglet price {price.value} vs allocated cost {breakeven.value} "
                      f"per piglet sold.")
        out.append(Recommendation(
            code="operating_margin_pct.negative",
            category="financial",
            priority=Priority.HIGH,
            title="Recorded expenses exceed revenue",
            message=f"Operating margin is {margin.value}% for the period.{detail}",
            action="Check the largest expense categories and run price scenarios.",
            kpi_code="operating_margin_pct",
            kpi_value=margin.value,
            potential=potential,
        ))
    feed = kpis.get("expense_share_pct.feed")
    if feed is not None and feed.value is not None and feed.value > feed_share_alert_pct:
        out.append(Recommendation(
            code="expense_share_pct.feed.high",
            category="financial",
            priority=Priority.LOW,
            title="Feed is a large share of expenses",
            message=(f"Feed is {feed.value}% of recorded expenses (alert above {feed_share_alert_pct}%, "
                     "a rule of thumb, not a benchmark)."),
            action="Run a feed price scenario and compare feed suppliers and rations.",
            kpi_code="expense_share_pct.feed",
            kpi_value=feed.value,
        ))
    return out


def _data_quality_rules(kpis: Mapping[str, KpiResult], issues: list[Issue],
                        totals: ProductionTotals) -> list[Recommendation]:
    out = [
        Recommendation(
            code=f"data_quality.{i.code}",
            category="data_quality",
            priority=Priority.MEDIUM,
            title="Production records do not balance",
            message=i.message,
            action="Check the weekly records or add opening/closing inventory.",
            potential=dict(i.details),
        )
        for i in issues
    ]
    if totals.sow_inventory_is_estimate and totals.average_sow_inventory is not None:
        out.append(Recommendation(
            code="data_quality.sow_inventory_estimate",
            category="data_quality",
            priority=Priority.LOW,
            title="Sow inventory is estimated",
            message=("Per-sow KPIs (PSY, farrowings per sow, sow mortality) use farm capacity as the "
                     "sow inventory."),
            action="Record the weekly sow inventory to make per-sow KPIs exact.",
        ))
    missing = sorted(c for c, k in kpis.items() if k.data_quality_status is DataQuality.MISSING_INPUT)
    if missing:
        out.append(Recommendation(
            code="data_quality.missing_inputs",
            category="data_quality",
            priority=Priority.LOW,
            title="Some KPIs cannot be calculated",
            message=f"Missing source data for: {', '.join(missing)}.",
            action="Add the missing records for the period.",
            potential={"kpi_codes": missing},
        ))
    return out


def recommend(
    *,
    kpis: list[KpiResult],
    issues: list[Issue],
    totals: ProductionTotals,
    benchmarks: Mapping[str, Benchmark],
    semen_doses_ordered: int | None = None,
    semen_cost: Decimal | None = None,
    currency: str = "EUR",
    feed_share_alert_pct: Decimal = FEED_SHARE_ALERT_PCT,
) -> list[Recommendation]:
    by_code = {k.code: k for k in kpis}
    recs = [
        *_kpi_rules(by_code, benchmarks, totals),
        *_semen_rules(by_code, semen_doses_ordered, semen_cost, currency),
        *_financial_rules(by_code, feed_share_alert_pct),
        *_data_quality_rules(by_code, issues, totals),
    ]
    # Stable: priority first, data quality after actionable items of the same priority.
    return sorted(recs, key=lambda r: (PRIORITY_ORDER[r.priority], r.category == "data_quality"))
