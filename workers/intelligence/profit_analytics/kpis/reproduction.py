"""Semen / insemination KPIs (Schema.md semen_usage: "potential measures")."""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from .. import FORMULA_VERSION
from ..models import DataQuality, KpiResult
from ._common import ratio_kpi


@dataclass(frozen=True)
class SemenTotals:
    doses_ordered: int | None = None
    doses_used: int | None = None
    semen_cost: Decimal | None = None
    farrowings: int | None = None
    piglets_born: int | None = None
    currency: str = "EUR"


def semen_kpis(t: SemenTotals) -> list[KpiResult]:
    wasted = None if t.doses_ordered is None or t.doses_used is None else t.doses_ordered - t.doses_used
    cohort_note = ("Period ratio; inseminations and farrowings may belong to different cohorts.",)
    return [
        KpiResult(
            code="semen_doses_wasted",
            label="Semen doses wasted",
            value=None if wasted is None else Decimal(wasted),
            unit="doses",
            formula="doses_ordered - doses_used",
            formula_version=FORMULA_VERSION,
            data_quality_status=DataQuality.MISSING_INPUT if wasted is None else DataQuality.OK,
            source_fields=("doses_ordered", "doses_used"),
            notes=("Negative means more doses used than ordered in the period (stock carried over).",)
            if wasted is not None and wasted < 0 else (),
        ),
        ratio_kpi(code="semen_wastage_pct", label="Semen wastage rate", numerator=wasted,
                  denominator=t.doses_ordered, unit="%", multiplier=100,
                  formula="(doses_ordered - doses_used) / doses_ordered * 100",
                  source_fields=("doses_ordered", "doses_used")),
        ratio_kpi(code="semen_cost_per_farrowing", label="Semen cost per farrowing", numerator=t.semen_cost,
                  denominator=t.farrowings, unit=t.currency, formula="semen_cost / farrowings",
                  source_fields=("semen_cost", "farrowings"), provisional=True, notes=cohort_note),
        ratio_kpi(code="semen_cost_per_piglet_born", label="Semen cost per piglet born", numerator=t.semen_cost,
                  denominator=t.piglets_born, unit=t.currency, formula="semen_cost / piglets_born",
                  source_fields=("semen_cost", "piglets_born"), provisional=True, notes=cohort_note),
    ]
