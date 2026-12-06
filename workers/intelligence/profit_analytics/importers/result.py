from __future__ import annotations

from dataclasses import dataclass, field
from typing import Generic, TypeVar

from ..models import Issue, Severity

T = TypeVar("T")


@dataclass
class ImportResult(Generic[T]):
    """Structured preview + validation report, shown to the user before commit."""

    records: list[T] = field(default_factory=list)
    issues: list[Issue] = field(default_factory=list)

    @property
    def can_commit(self) -> bool:
        return not any(i.severity is Severity.ERROR for i in self.issues)
