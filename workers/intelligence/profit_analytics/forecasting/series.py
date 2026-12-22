"""A farm's weekly records as aligned numeric series, one value per ISO week."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

# Series the models read. Missing weeks / values are None, never 0.
FIELDS = ("inseminations", "farrowings", "piglets_born", "piglets_weaned", "piglets_sold")
# Series a forecast can be asked for.
TARGETS = ("farrowings", "piglets_born", "piglets_weaned", "piglets_sold")

Values = list[float | None]


@dataclass(frozen=True)
class WeeklySeries:
    """Continuous weekly index starting on `start` (a Monday); week i starts at start + 7*i days."""

    start: date
    values: dict[str, Values]

    def __len__(self) -> int:
        return len(next(iter(self.values.values()), []))

    def week_start(self, i: int) -> date:
        return self.start + timedelta(weeks=i)

    def head(self, n: int) -> WeeklySeries:
        """The first n weeks: the history a forecast made at the end of week n-1 may see."""
        return WeeklySeries(self.start, {k: v[:n] for k, v in self.values.items()})

    def observed(self, field: str) -> int:
        return sum(v is not None for v in self.values.get(field, []))


def _as_date(v: Any) -> date:
    if isinstance(v, date):
        return v
    if isinstance(v, str):
        return date.fromisoformat(v[:10])
    raise ValueError(f"week_start must be an ISO date, got {v!r}")


def _as_number(v: Any, field: str) -> float | None:
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0:
        raise ValueError(f"{field} must be a non-negative number or null, got {v!r}")
    return float(v)


def build_series(rows: Iterable[Mapping[str, Any]]) -> WeeklySeries:
    """Rows with `week_start` (Monday) and count fields → aligned series.

    Weeks missing between the first and last row become None in every field, so a gap is never
    read as a week with zero piglets.
    """
    by_week: dict[date, Mapping[str, Any]] = {}
    for row in rows:
        ws = _as_date(row.get("week_start"))
        if ws.weekday() != 0:
            raise ValueError(f"week_start must be a Monday, got {ws.isoformat()}")
        if ws in by_week:
            raise ValueError(f"duplicate week {ws.isoformat()}")
        by_week[ws] = row
    if not by_week:
        return WeeklySeries(date(1970, 1, 5), {f: [] for f in FIELDS})
    start, end = min(by_week), max(by_week)
    n = (end - start).days // 7 + 1
    values: dict[str, Values] = {f: [None] * n for f in FIELDS}
    for ws, row in by_week.items():
        i = (ws - start).days // 7
        for f in FIELDS:
            values[f][i] = _as_number(row.get(f), f)
    return WeeklySeries(start, values)
