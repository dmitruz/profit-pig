from __future__ import annotations

from dataclasses import asdict, dataclass, field
from decimal import Decimal
from enum import Enum
from typing import Any


class DataQuality(str, Enum):
    OK = "ok"
    PROVISIONAL = "provisional"  # e.g. approximate denominator, period (not cohort) ratio
    MISSING_INPUT = "missing_input"
    NOT_APPLICABLE = "not_applicable"  # e.g. division by zero


class Severity(str, Enum):
    ERROR = "error"
    WARNING = "warning"
    INFO = "info"


@dataclass(frozen=True)
class KpiResult:
    """KPI response shape from Kpi_definition.md section 8."""

    code: str
    label: str
    value: Decimal | None
    unit: str
    formula: str
    formula_version: str
    data_quality_status: DataQuality
    source_fields: tuple[str, ...]
    benchmark_range: tuple[Decimal, Decimal] | None = None
    notes: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        d["value"] = None if self.value is None else str(self.value)
        d["data_quality_status"] = self.data_quality_status.value
        if self.benchmark_range is not None:
            d["benchmark_range"] = [str(v) for v in self.benchmark_range]
        return d


@dataclass(frozen=True)
class Issue:
    """A validation / reconciliation finding. Source values are never altered."""

    code: str
    severity: Severity
    message: str
    location: str | None = None  # e.g. "row 12" or "week 7"
    details: dict[str, Any] = field(default_factory=dict)
