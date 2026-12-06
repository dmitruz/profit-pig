"""Parser for monthly expenditure workbooks (e.g. expenditures.xlsx).

Layout: columns Month | expenditure_name | cost. Each month is a block of category
rows closed by a 'SUM' row; a final 'ALL' row holds the annual total. The month
label may appear on any row of its block, or be missing.
"""

from __future__ import annotations

import calendar
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path

from openpyxl import load_workbook

from ..models import Issue, Severity
from ..reconciliation import total_check
from .result import ImportResult

# Source label (lower-cased) -> expense_categories.code from Schema.md
CATEGORY_MAP: dict[str, str] = {
    "food": "feed",
    "feed": "feed",
    "labour": "labour",
    "labor": "labour",
    "electricity": "electricity",
    "medicine": "medicine",
    "vaccination": "vaccination",
    "veterinarian": "veterinary",
    "veterinary": "veterinary",
    "insemination": "insemination",
    "utilisation": "utilisation",
    "utilization": "utilisation",
    "bedding": "bedding",
    "machinery": "machinery",
    "other": "other",
}
EXPECTED_CATEGORIES = frozenset(CATEGORY_MAP.values())

_MONTHS: dict[str, int] = {}
for _i in range(1, 13):
    _MONTHS[calendar.month_name[_i].lower()] = _i
    _MONTHS[calendar.month_abbr[_i].lower()] = _i


@dataclass(frozen=True)
class ExpenseRecord:
    year: int
    month: int
    category_code: str
    source_label: str | None
    amount: Decimal
    currency: str
    source_row: int


def _month_number(label: object) -> int | None:
    return _MONTHS.get(str(label or "").strip().lower())


def _decimal(v: object) -> Decimal | None:
    if v is None or isinstance(v, bool):
        return None
    try:
        return Decimal(str(v))
    except InvalidOperation:
        return None


def parse_expenses_xlsx(path: str | Path, year: int, currency: str = "EUR") -> ImportResult[ExpenseRecord]:
    wb = load_workbook(path, data_only=True, read_only=True)
    ws = wb.worksheets[0]
    result: ImportResult[ExpenseRecord] = ImportResult()
    issues = result.issues

    block: list[tuple[int, tuple]] = []
    block_index = 0
    month_totals: list[Decimal] = []

    for row_no, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        first = str(r[0] or "").strip().upper()
        if first == "SUM":
            block_index += 1
            month = _resolve_month(block, block_index, issues)
            records = _block_records(block, year, month, currency, issues)
            result.records.extend(records)
            recorded = _decimal(r[2])
            if recorded is None:
                issues.append(Issue("missing_month_total", Severity.WARNING,
                                    "Month SUM value is empty (formula without cached value?).", f"row {row_no}"))
            else:
                month_totals.append(recorded)
                if issue := total_check("expense_month_total", recorded, [x.amount for x in records],
                                        f"row {row_no} ({calendar.month_name[month]})"):
                    issues.append(issue)
            block = []
        elif first == "ALL":
            recorded = _decimal(r[2])
            if recorded is not None and (issue := total_check(
                    "expense_annual_total", recorded, [x.amount for x in result.records], f"row {row_no}")):
                issues.append(issue)
        elif any(c is not None for c in r):
            block.append((row_no, r))

    if block:
        issues.append(Issue("unterminated_block", Severity.WARNING,
                            f"{len(block)} row(s) after the last SUM row were ignored.", f"row {block[0][0]}"))
    return result


def _resolve_month(block: list[tuple[int, tuple]], block_index: int, issues: list[Issue]) -> int:
    """Month = label found in the block; fall back to block order (1st block = January)."""
    labels = {(_month_number(r[0]), row_no) for row_no, r in block if r[0] is not None}
    months = {m for m, _ in labels if m is not None}
    for m, row_no in labels:
        if m is None:
            issues.append(Issue("unknown_month_label", Severity.WARNING, "Unrecognised month label.", f"row {row_no}"))
    if len(months) > 1:
        issues.append(Issue("conflicting_month_labels", Severity.ERROR,
                            f"Block {block_index} has several month labels.", f"row {block[0][0]}"))
    if months:
        month = next(iter(months))
        if month != block_index:
            issues.append(Issue("month_order", Severity.WARNING,
                                f"Block {block_index} is labelled {calendar.month_name[month]}.", f"row {block[0][0]}"))
        return month
    issues.append(Issue("month_inferred", Severity.INFO,
                        f"No month label; assumed {calendar.month_name[block_index]} from block order.",
                        f"row {block[0][0]}" if block else None))
    return block_index


def _block_records(block: list[tuple[int, tuple]], year: int, month: int, currency: str,
                   issues: list[Issue]) -> list[ExpenseRecord]:
    records: list[ExpenseRecord] = []
    for row_no, r in block:
        label = str(r[1]).strip() if r[1] is not None else None
        amount = _decimal(r[2])
        if amount is None:
            issues.append(Issue("missing_amount", Severity.ERROR, "Expense amount is missing or not a number.", f"row {row_no}"))
            continue
        code = CATEGORY_MAP.get((label or "").lower())
        if code is None:
            issues.append(Issue("unclassified_expense", Severity.WARNING,
                                f"Category {label!r} not recognised; stored as 'unclassified'.", f"row {row_no}"))
            code = "unclassified"
        records.append(ExpenseRecord(year, month, code, label, amount, currency, row_no))

    present = {x.category_code for x in records}
    for cat in sorted(EXPECTED_CATEGORIES - present):
        issues.append(Issue("missing_category", Severity.WARNING,
                            f"No '{cat}' expense recorded for {calendar.month_name[month]}; not treated as zero.",
                            calendar.month_name[month], {"category": cat, "month": month}))
    return records
