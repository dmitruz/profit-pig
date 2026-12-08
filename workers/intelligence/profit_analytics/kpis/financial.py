"""Financial KPIs (Kpi_definition.md, section 2)."""

from __future__ import annotations

from dataclasses import dataclass, field
from decimal import Decimal

from .. import FORMULA_VERSION
from ..models import DataQuality, KpiResult
from ._common import q, ratio_kpi


@dataclass(frozen=True)
class FinancialInputs:
    """Money values in farm currency. None = not recorded (never treated as zero)."""

    piglet_sales_revenue: Decimal | None = None
    sow_sales_revenue: Decimal | None = None
    other_revenue: Decimal | None = None
    expenses_by_category: dict[str, Decimal] = field(default_factory=dict)
    piglets_sold: int | None = None
    feed_cost: Decimal | None = None  # feed expenses (used by scenarios)
    feed_kg: Decimal | None = None  # quantity from feed usage records
    feed_usage_cost: Decimal | None = None  # cost of the SAME feed usage records as feed_kg
    currency: str = "EUR"


def _sum_or_none(*values: Decimal | None) -> Decimal | None:
    return None if any(v is None for v in values) else sum(values, Decimal(0))


def _value_kpi(code: str, label: str, value: Decimal | None, unit: str, formula: str,
               source_fields: tuple[str, ...], notes: tuple[str, ...] = ()) -> KpiResult:
    return KpiResult(
        code=code,
        label=label,
        value=None if value is None else q(value),
        unit=unit,
        formula=formula,
        formula_version=FORMULA_VERSION,
        data_quality_status=DataQuality.MISSING_INPUT if value is None else DataQuality.OK,
        source_fields=source_fields,
        notes=notes if value is not None else notes + ("One or more source values are missing.",),
    )


def financial_kpis(f: FinancialInputs) -> list[KpiResult]:
    cur = f.currency
    total_revenue = _sum_or_none(f.piglet_sales_revenue, f.sow_sales_revenue, f.other_revenue)
    total_expenses = sum(f.expenses_by_category.values(), Decimal(0)) if f.expenses_by_category else None
    surplus = None if total_revenue is None or total_expenses is None else total_revenue - total_expenses
    piglet_only = (
        None if f.piglet_sales_revenue is None or total_expenses is None
        else f.piglet_sales_revenue - total_expenses
    )

    kpis = [
        _value_kpi("total_revenue", "Total revenue", total_revenue, cur,
                   "piglet_sales + sow_sales + other_revenue",
                   ("piglet_sales_revenue", "sow_sales_revenue", "other_revenue")),
        _value_kpi("total_expenses", "Total expenses", total_expenses, cur,
                   "SUM(expenses)", ("expenses",)),
        _value_kpi("operating_surplus", "Operating surplus", surplus, cur,
                   "total_revenue - total_expenses", ("total_revenue", "total_expenses"),
                   ("Operating result from recorded categories; not statutory net profit.",)),
        ratio_kpi(code="operating_margin_pct", label="Operating margin", numerator=surplus,
                  denominator=total_revenue, unit="%", multiplier=100,
                  formula="operating_surplus / total_revenue * 100",
                  source_fields=("operating_surplus", "total_revenue")),
        ratio_kpi(code="avg_piglet_price", label="Average piglet selling price",
                  numerator=f.piglet_sales_revenue, denominator=f.piglets_sold, unit=cur,
                  formula="piglet_sales_revenue / piglets_sold",
                  source_fields=("piglet_sales_revenue", "piglets_sold"),
                  notes=("Weighted average from totals.",)),
        ratio_kpi(code="allocated_cost_per_piglet_sold", label="Allocated cost per sold piglet",
                  numerator=total_expenses, denominator=f.piglets_sold, unit=cur,
                  formula="total_expenses / piglets_sold",
                  source_fields=("total_expenses", "piglets_sold"),
                  notes=("Full-farm allocation, also the allocated break-even piglet price.",)),
        ratio_kpi(code="piglet_only_surplus_per_piglet", label="Piglet-only allocated surplus per sold piglet",
                  numerator=piglet_only, denominator=f.piglets_sold, unit=cur,
                  formula="(piglet_sales_revenue - total_expenses) / piglets_sold",
                  source_fields=("piglet_sales_revenue", "total_expenses", "piglets_sold")),
        ratio_kpi(code="feed_cost_per_kg", label="Feed cost per kg", numerator=f.feed_usage_cost,
                  denominator=f.feed_kg, unit=f"{cur}/kg", places=4,
                  formula="feed_usage_cost / feed_kg", source_fields=("feed_usage_cost", "feed_kg"),
                  notes=("Valid only when cost and quantity cover the same feed and period.",)),
    ]
    if total_expenses:
        for cat, amount in sorted(f.expenses_by_category.items()):
            kpis.append(ratio_kpi(code=f"expense_share_pct.{cat}", label=f"Expense share: {cat}",
                                  numerator=amount, denominator=total_expenses, unit="%",
                                  multiplier=100, formula="category_expenses / total_expenses * 100",
                                  source_fields=("expenses",)))
    return kpis
