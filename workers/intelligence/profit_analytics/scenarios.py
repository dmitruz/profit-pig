"""What-if scenario formulas (Kpi_definition.md, section 7)."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from .kpis._common import q


@dataclass(frozen=True)
class ScenarioResult:
    name: str
    baseline_operating_surplus: Decimal
    scenario_operating_surplus: Decimal
    delta: Decimal
    changed_inputs: dict[str, str]
    assumptions: tuple[str, ...]


def feed_price_change(baseline_surplus: Decimal, baseline_feed_cost: Decimal, change_pct: Decimal) -> ScenarioResult:
    extra = baseline_feed_cost * change_pct / 100
    return ScenarioResult(
        name="feed_price_change",
        baseline_operating_surplus=q(baseline_surplus),
        scenario_operating_surplus=q(baseline_surplus - extra),
        delta=q(-extra),
        changed_inputs={"feed_price_change_pct": str(change_pct)},
        assumptions=("Feed quantity and all other factors unchanged.",),
    )


def piglet_price_change(baseline_surplus: Decimal, piglets_sold: int, change_per_piglet: Decimal) -> ScenarioResult:
    revenue_change = Decimal(piglets_sold) * change_per_piglet
    return ScenarioResult(
        name="piglet_price_change",
        baseline_operating_surplus=q(baseline_surplus),
        scenario_operating_surplus=q(baseline_surplus + revenue_change),
        delta=q(revenue_change),
        changed_inputs={"piglet_price_change_per_head": str(change_per_piglet)},
        assumptions=("Sales volume and costs unchanged.",),
    )


def mortality_improvement_survivors(population: int, baseline_rate_pct: Decimal, scenario_rate_pct: Decimal) -> Decimal:
    """Potential additional survivors. This is NOT a profit estimate."""
    return q(Decimal(population) * (baseline_rate_pct - scenario_rate_pct) / 100)
