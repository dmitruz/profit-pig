"""Data reconciliation checks (Kpi_definition.md, section 6).

Checks only report differences; they never modify source values.
"""

from __future__ import annotations

from decimal import Decimal

from .models import Issue, Severity


def pre_weaning_balance(piglets_born: int, dead_piglets_0_8: int, piglets_weaned: int) -> Issue | None:
    expected = piglets_born - dead_piglets_0_8
    diff = piglets_weaned - expected
    if diff == 0:
        return None
    return Issue(
        code="pre_weaning_balance",
        severity=Severity.WARNING,
        message=(
            f"Born - dead 0-8 kg = {expected}, but {piglets_weaned} weaned were recorded "
            f"(difference {diff:+d}). Periods may not align with cohorts; source values kept."
        ),
        details={"expected_weaned": expected, "recorded_weaned": piglets_weaned, "difference": diff},
    )


def weaner_balance(
    piglets_weaned: int,
    dead_weaners_9_35: int,
    piglets_sold: int,
    opening_inventory: int | None = None,
    closing_inventory: int | None = None,
) -> Issue | None:
    if opening_inventory is None or closing_inventory is None:
        expected = piglets_weaned - dead_weaners_9_35
        diff = piglets_sold - expected
        if diff == 0:
            return None
        return Issue(
            code="weaner_balance",
            severity=Severity.WARNING,
            message=(
                f"Weaned - dead 9-35 kg = {expected}, but {piglets_sold} sold (difference {diff:+d}). "
                "Opening/closing weaner inventory is needed to explain it."
            ),
            details={"expected_sold": expected, "recorded_sold": piglets_sold, "difference": diff,
                     "inventory_available": False},
        )
    residual = opening_inventory + piglets_weaned - dead_weaners_9_35 - piglets_sold - closing_inventory
    if residual == 0:
        return None
    return Issue(
        code="weaner_balance",
        severity=Severity.WARNING,
        message=f"Weaner inventory movements do not balance (residual {residual:+d} animals).",
        details={"residual": residual, "inventory_available": True},
    )


def total_check(code: str, recorded_total: Decimal, items: list[Decimal], location: str | None = None,
                tolerance: Decimal = Decimal("0.01")) -> Issue | None:
    computed = sum(items, Decimal(0))
    diff = recorded_total - computed
    if abs(diff) <= tolerance:
        return None
    return Issue(
        code=code,
        severity=Severity.WARNING,
        message=f"Recorded total {recorded_total} differs from sum of items {computed} (difference {diff}).",
        location=location,
        details={"recorded": str(recorded_total), "computed": str(computed), "difference": str(diff)},
    )
