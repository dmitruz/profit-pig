"""Parsers for flat CSV exports: one header row, one record per row.

Unlike the Excel workbooks (report layouts with total rows), a CSV is a plain table, so the
column names identify the fields. Accepted delimiters: comma, semicolon, tab. With a
semicolon delimiter a decimal comma is accepted in amounts (European spreadsheet exports).

Weekly production columns (any subset of the count fields):
    iso_year, iso_week   or   week_start (YYYY-MM-DD or DD.MM.YYYY)
    farrowings, inseminations, pregnant_sows, sow_inventory, dead_sows, culled_sows_sold,
    piglets_born, dead_piglets_0_8, piglets_weaned, dead_weaners_9_35, piglets_sold,
    opening_weaner_inventory, weaner_inventory (= closing)

Expense columns:
    month (1-12 or name), category (code or label), amount; optional year, description, currency
"""

from __future__ import annotations

import csv
import io
import re
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

from ..models import Issue, Severity
from .expenses_xlsx import CATEGORY_MAP, EXPECTED_CATEGORIES, ExpenseRecord, _month_number
from .production_xlsx import WeeklyProduction
from .result import ImportResult

MAX_ROWS = 10_000

WEEKLY_COUNT_FIELDS = (
    "farrowings", "inseminations", "pregnant_sows", "sow_inventory", "dead_sows", "culled_sows_sold",
    "piglets_born", "dead_piglets_0_8", "piglets_weaned", "dead_weaners_9_35", "piglets_sold",
    "opening_weaner_inventory", "weaner_inventory",
)
WEEKLY_ALIASES = {
    "year": "iso_year", "week": "iso_week", "closing_weaner_inventory": "weaner_inventory",
    "weaners_on_farm": "weaner_inventory", "culled_sows": "culled_sows_sold",
}
EXPENSE_ALIASES = {"category_code": "category", "cost": "amount", "expenditure_name": "category"}
CATEGORY_CODES = EXPECTED_CATEGORIES | {"unclassified"}


class CsvFormatError(ValueError):
    """The file is not a readable CSV table (reported to the user as one error)."""


@dataclass(frozen=True)
class _Table:
    header: list[str]
    rows: list[tuple[int, dict[str, str]]]  # (1-based line number, column -> raw text)
    delimiter: str


def _norm(name: str) -> str:
    return re.sub(r"[\s\-]+", "_", name.strip().lower())


def read_table(path: str | Path, aliases: dict[str, str]) -> _Table:
    raw = Path(path).read_bytes()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as e:
        raise CsvFormatError("File is not UTF-8 text; export the CSV as UTF-8.") from e
    first = text.split("\n", 1)[0]
    delimiter = max((",", ";", "\t"), key=first.count)
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    try:
        header_row = next(reader)
    except StopIteration as e:
        raise CsvFormatError("File is empty.") from e
    header = [aliases.get(_norm(h), _norm(h)) for h in header_row]
    if len(set(h for h in header if h)) != len([h for h in header if h]):
        raise CsvFormatError("Header has duplicate column names.")
    rows: list[tuple[int, dict[str, str]]] = []
    for values in reader:
        if not any(v.strip() for v in values):
            continue
        if len(rows) >= MAX_ROWS:
            raise CsvFormatError(f"More than {MAX_ROWS} rows; split the file.")
        rows.append((reader.line_num, {h: v.strip() for h, v in zip(header, values) if h}))
    return _Table(header, rows, delimiter)


def _count(v: str | None, field: str, loc: str, issues: list[Issue]) -> int | None:
    if v is None or v == "":
        return None  # missing is not zero
    try:
        d = Decimal(v.replace(" ", ""))
    except InvalidOperation:
        d = None
    if d is None or d < 0 or d != d.to_integral_value():
        issues.append(Issue("invalid_count", Severity.ERROR,
                            f"'{field}' must be a non-negative whole number, got {v!r}.", loc))
        return None
    return int(d)


def _date(v: str) -> date | None:
    for fmt in ("%Y-%m-%d", "%d.%m.%Y"):
        try:
            return datetime.strptime(v, fmt).date()
        except ValueError:
            pass
    return None


def parse_weekly_production_csv(path: str | Path, default_year: int | None = None) -> ImportResult[WeeklyProduction]:
    result: ImportResult[WeeklyProduction] = ImportResult()
    issues = result.issues
    try:
        table = read_table(path, WEEKLY_ALIASES)
    except CsvFormatError as e:
        issues.append(Issue("invalid_csv", Severity.ERROR, str(e)))
        return result

    has_week = "iso_week" in table.header
    if not has_week and "week_start" not in table.header:
        issues.append(Issue("missing_columns", Severity.ERROR, "Need iso_week (with iso_year) or week_start."))
        return result
    if has_week and "iso_year" not in table.header and "week_start" not in table.header and default_year is None:
        issues.append(Issue("missing_year", Severity.ERROR,
                            "No iso_year column; pass the year with the upload or add the column."))
        return result
    fields = [f for f in WEEKLY_COUNT_FIELDS if f in table.header]
    if not fields:
        issues.append(Issue("missing_columns", Severity.ERROR,
                            f"No data columns found. Expected any of: {', '.join(WEEKLY_COUNT_FIELDS)}."))
        return result
    known = {"iso_year", "iso_week", "week_start", "season", *WEEKLY_COUNT_FIELDS}
    if unknown := [h for h in table.header if h and h not in known]:
        issues.append(Issue("ignored_columns", Severity.WARNING, f"Columns ignored: {', '.join(unknown)}."))

    seen: set[tuple[int, int]] = set()
    for line, r in table.rows:
        loc = f"line {line}"
        week = _resolve_week(r, default_year, loc, issues)
        if week is None:
            continue
        iso_year, iso_week, start = week
        if (iso_year, iso_week) in seen:
            issues.append(Issue("duplicate_week", Severity.ERROR, f"Duplicate ISO week {(iso_year, iso_week)}.", loc))
            continue
        seen.add((iso_year, iso_week))
        vals = {f: _count(r.get(f), f, loc, issues) for f in WEEKLY_COUNT_FIELDS}
        result.records.append(WeeklyProduction(
            iso_year=iso_year, iso_week=iso_week, week_start=start, season=r.get("season") or None,
            source_row=line, **vals))
    if not table.rows:
        issues.append(Issue("no_records", Severity.ERROR, "The file has a header but no data rows."))
    return result


def _resolve_week(r: dict[str, str], default_year: int | None, loc: str,
                  issues: list[Issue]) -> tuple[int, int, date] | None:
    start = None
    if r.get("week_start"):
        start = _date(r["week_start"])
        if start is None:
            issues.append(Issue("invalid_date", Severity.ERROR, f"Cannot read week_start {r['week_start']!r}.", loc))
            return None
        if start.isoweekday() != 1:
            issues.append(Issue("week_not_monday", Severity.WARNING, f"Week starts on {start}, not a Monday.", loc))
    if r.get("iso_week"):
        year_text = r.get("iso_year") or (str(start.isocalendar()[0]) if start else None) or (
            str(default_year) if default_year else None)
        try:
            iso_year, iso_week = int(year_text or ""), int(r["iso_week"])
            monday = date.fromisocalendar(iso_year, iso_week, 1)
        except ValueError:
            issues.append(Issue("invalid_week", Severity.ERROR,
                                f"Invalid ISO week {r.get('iso_week')!r} / year {year_text!r}.", loc))
            return None
        if start is not None and start.isocalendar()[:2] != (iso_year, iso_week):
            issues.append(Issue("week_number_mismatch", Severity.ERROR,
                                f"week_start {start} is not in ISO week {iso_year}-W{iso_week:02d}.", loc))
            return None
        return iso_year, iso_week, monday
    if start is None:
        issues.append(Issue("missing_week", Severity.ERROR, "Row has no week.", loc))
        return None
    iso_year, iso_week, _ = start.isocalendar()
    return iso_year, iso_week, date.fromisocalendar(iso_year, iso_week, 1)


def _amount(v: str, delimiter: str) -> Decimal | None:
    v = v.replace(" ", "").replace(" ", "")
    if delimiter == ";" and "," in v:
        v = v.replace(".", "").replace(",", ".")  # 1.234,56 -> 1234.56
    try:
        d = Decimal(v)
    except InvalidOperation:
        return None
    return d if d.is_finite() else None


def parse_expenses_csv(path: str | Path, year: int, currency: str = "EUR") -> ImportResult[ExpenseRecord]:
    result: ImportResult[ExpenseRecord] = ImportResult()
    issues = result.issues
    try:
        table = read_table(path, EXPENSE_ALIASES)
    except CsvFormatError as e:
        issues.append(Issue("invalid_csv", Severity.ERROR, str(e)))
        return result
    if missing := [c for c in ("month", "category", "amount") if c not in table.header]:
        issues.append(Issue("missing_columns", Severity.ERROR, f"Missing columns: {', '.join(missing)}."))
        return result
    known = {"year", "month", "category", "amount", "description", "currency"}
    if unknown := [h for h in table.header if h and h not in known]:
        issues.append(Issue("ignored_columns", Severity.WARNING, f"Columns ignored: {', '.join(unknown)}."))

    for line, r in table.rows:
        loc = f"line {line}"
        if r.get("year") and r["year"] != str(year):
            issues.append(Issue("year_mismatch", Severity.ERROR,
                                f"Row year {r['year']} differs from the import year {year}.", loc))
            continue
        if r.get("currency") and r["currency"].upper() != currency.upper():
            issues.append(Issue("currency_mismatch", Severity.ERROR,
                                f"Row currency {r['currency']} differs from the farm currency {currency}.", loc))
            continue
        m = r.get("month", "")
        month = int(m) if m.isdigit() and 1 <= int(m) <= 12 else _month_number(m)
        if month is None:
            issues.append(Issue("invalid_month", Severity.ERROR, f"Cannot read month {m!r}.", loc))
            continue
        amount = _amount(r.get("amount", ""), table.delimiter)
        if amount is None or amount < 0:
            issues.append(Issue("invalid_amount", Severity.ERROR,
                                f"Amount must be a non-negative number, got {r.get('amount')!r}.", loc))
            continue
        label = r.get("category", "")
        code = _norm(label) if _norm(label) in CATEGORY_CODES else CATEGORY_MAP.get(label.lower())
        if code is None:
            issues.append(Issue("unclassified_expense", Severity.WARNING,
                                f"Category {label!r} not recognised; stored as 'unclassified'.", loc))
            code = "unclassified"
        result.records.append(ExpenseRecord(year, month, code, r.get("description") or label or None,
                                            amount, currency, line))

    if not table.rows:
        issues.append(Issue("no_records", Severity.ERROR, "The file has a header but no data rows."))
    for month in sorted({x.month for x in result.records}):
        present = {x.category_code for x in result.records if x.month == month}
        for cat in sorted(EXPECTED_CATEGORIES - present):
            issues.append(Issue("missing_category", Severity.WARNING,
                                f"No '{cat}' expense recorded for month {month}; not treated as zero.",
                                f"month {month}", {"category": cat, "month": month}))
    return result
