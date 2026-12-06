from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from .. import FORMULA_VERSION
from ..models import DataQuality, KpiResult

Number = int | Decimal


def to_decimal(v: Number | None) -> Decimal | None:
    return None if v is None else Decimal(v)


def q(v: Decimal, places: int = 2) -> Decimal:
    return v.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def ratio_kpi(
    *,
    code: str,
    label: str,
    numerator: Number | None,
    denominator: Number | None,
    unit: str,
    formula: str,
    source_fields: tuple[str, ...],
    multiplier: int = 1,
    places: int = 2,
    provisional: bool = False,
    benchmark_range: tuple[Decimal, Decimal] | None = None,
    notes: tuple[str, ...] = (),
) -> KpiResult:
    """Build a ratio KPI. Missing data is not zero; zero denominator -> N/A."""
    common = dict(
        code=code,
        label=label,
        unit=unit,
        formula=formula,
        formula_version=FORMULA_VERSION,
        source_fields=source_fields,
        benchmark_range=benchmark_range,
    )
    if numerator is None or denominator is None:
        return KpiResult(
            value=None,
            data_quality_status=DataQuality.MISSING_INPUT,
            notes=notes + ("One or more source values are missing.",),
            **common,
        )
    if Decimal(denominator) == 0:
        return KpiResult(
            value=None,
            data_quality_status=DataQuality.NOT_APPLICABLE,
            notes=notes + ("Denominator is zero.",),
            **common,
        )
    value = q(Decimal(numerator) * multiplier / Decimal(denominator), places)
    return KpiResult(
        value=value,
        data_quality_status=DataQuality.PROVISIONAL if provisional else DataQuality.OK,
        notes=notes,
        **common,
    )
