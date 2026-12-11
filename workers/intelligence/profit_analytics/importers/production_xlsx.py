"""Parser for the weekly sow & piglet production workbook (e.g. 2025_sow_piglet_production.xlsx).

Layout: title rows, a header row starting with 'Week', then 'Week N' rows grouped
into 'Period N Total' rows and a final 'ANNUAL TOTAL' row.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

from openpyxl import load_workbook

from ..models import Issue, Severity
from .result import ImportResult

# header text (lower-cased, prefix match) -> field name
HEADER_MAP: dict[str, str] = {
    "farrowing sows": "farrowings",
    "insemination": "inseminations",
    "pregnant sows": "pregnant_sows",
    "dead sows": "dead_sows",
    "sows sold": "culled_sows_sold",
    "piglets born": "piglets_born",
    "piglets weaned": "piglets_weaned",
    "piglets sold": "piglets_sold",
    "weaners on farm": "weaner_inventory",
}
# Flow fields can be summed over weeks; stock fields (levels) cannot.
FLOW_FIELDS = ("farrowings", "inseminations", "dead_sows", "culled_sows_sold",
               "piglets_born", "piglets_weaned", "piglets_sold")

WEEK_RE = re.compile(r"^week\s+(\d{1,2})$", re.I)
PERIOD_RE = re.compile(r"^period\s+(\d{1,2})\s+total$", re.I)
DATE_RE = re.compile(r"(\d{2}\.\d{2}\.\d{4})")


@dataclass(frozen=True)
class WeeklyProduction:
    iso_year: int
    iso_week: int
    week_start: date
    season: str | None
    farrowings: int | None
    inseminations: int | None
    pregnant_sows: int | None
    dead_sows: int | None
    culled_sows_sold: int | None
    piglets_born: int | None
    piglets_weaned: int | None
    piglets_sold: int | None
    weaner_inventory: int | None
    source_row: int
    # Not in the weekly workbook; filled by the CSV importer when the columns are present.
    dead_piglets_0_8: int | None = None
    dead_weaners_9_35: int | None = None
    sow_inventory: int | None = None
    opening_weaner_inventory: int | None = None


def _int_or_none(v: object, field: str, row: int, issues: list[Issue]) -> int | None:
    if v is None or (isinstance(v, str) and not v.strip()):
        return None  # missing is not zero
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0 or int(v) != v:
        issues.append(Issue("invalid_count", Severity.ERROR,
                            f"'{field}' must be a non-negative whole number, got {v!r}.", f"row {row}"))
        return None
    return int(v)


def parse_weekly_production_xlsx(path: str | Path, sheet: str | None = None) -> ImportResult[WeeklyProduction]:
    wb = load_workbook(path, data_only=True, read_only=True)
    ws = wb[sheet] if sheet else wb.worksheets[0]
    result: ImportResult[WeeklyProduction] = ImportResult()
    issues = result.issues

    rows = list(ws.iter_rows(values_only=True))
    header_idx = next((i for i, r in enumerate(rows) if r and str(r[0] or "").strip().lower() == "week"), None)
    if header_idx is None:
        issues.append(Issue("header_not_found", Severity.ERROR, "No header row starting with 'Week' found."))
        return result

    header = [str(c or "").strip().lower() for c in rows[header_idx]]
    columns: dict[str, int] = {}
    for col, text in enumerate(header):
        for prefix, field in HEADER_MAP.items():
            if text.startswith(prefix):
                columns[field] = col
    if "season" in header:
        columns["season"] = header.index("season")
    missing = [f for f in HEADER_MAP.values() if f not in columns]
    if missing:
        issues.append(Issue("missing_columns", Severity.ERROR, f"Missing columns: {', '.join(missing)}."))
        return result

    period_weeks: list[WeeklyProduction] = []
    for offset, r in enumerate(rows[header_idx + 1:], start=header_idx + 2):
        label = str(r[0] or "").strip()
        if m := WEEK_RE.match(label):
            dates = DATE_RE.findall(str(r[1] or ""))
            if not dates:
                issues.append(Issue("invalid_date_range", Severity.ERROR, "Cannot read week date range.", f"row {offset}"))
                continue
            start = datetime.strptime(dates[0], "%d.%m.%Y").date()
            iso_year, iso_week, iso_weekday = start.isocalendar()
            if iso_weekday != 1:
                issues.append(Issue("week_not_monday", Severity.WARNING, f"Week starts on {start}, not a Monday.", f"row {offset}"))
            if iso_week != int(m.group(1)):
                issues.append(Issue("week_number_mismatch", Severity.WARNING,
                                    f"Label says week {m.group(1)} but {start} is ISO week {iso_week}.", f"row {offset}"))
            vals = {f: _int_or_none(r[c], f, offset, issues) for f, c in columns.items() if f != "season"}
            rec = WeeklyProduction(iso_year=iso_year, iso_week=iso_week, week_start=start,
                                   season=r[columns["season"]] if "season" in columns else None,
                                   source_row=offset, **vals)
            result.records.append(rec)
            period_weeks.append(rec)
        elif PERIOD_RE.match(label):
            _check_totals(r, columns, period_weeks, f"row {offset} ({label})", issues)
            period_weeks = []
        elif label.lower().startswith("annual total"):
            _check_totals(r, columns, result.records, f"row {offset} (annual total)", issues)

    seen: set[tuple[int, int]] = set()
    for rec in result.records:
        key = (rec.iso_year, rec.iso_week)
        if key in seen:
            issues.append(Issue("duplicate_week", Severity.ERROR, f"Duplicate ISO week {key}.", f"row {rec.source_row}"))
        seen.add(key)
    return result


def _check_totals(row: tuple, columns: dict[str, int], weeks: list[WeeklyProduction],
                  location: str, issues: list[Issue]) -> None:
    for field in FLOW_FIELDS:
        recorded = row[columns[field]]
        if recorded is None:
            continue
        computed = sum(getattr(w, field) or 0 for w in weeks)
        if recorded != computed:
            issues.append(Issue("total_mismatch", Severity.WARNING,
                                f"{field}: recorded total {recorded}, sum of weeks {computed}.", location,
                                {"field": field, "recorded": recorded, "computed": computed}))
