import json
from decimal import Decimal
from pathlib import Path

from profit_analytics.cli import run
from profit_analytics.importers import parse_expenses_csv, parse_weekly_production_csv

FIXTURES = Path(__file__).parent / "fixtures"


def _write(tmp_path: Path, text: str, name: str = "data.csv", encoding: str = "utf-8") -> Path:
    p = tmp_path / name
    p.write_bytes(text.encode(encoding))
    return p


def _codes(result):
    return {i.code for i in result.issues}


def test_dead_piglets_fixture_with_year_from_upload():
    res = parse_weekly_production_csv(FIXTURES / "2025_dead_piglets_0_8.csv", default_year=2025)
    assert res.can_commit
    assert len(res.records) == 52
    assert sum(r.dead_piglets_0_8 for r in res.records) == 689  # matches the 2025 annual total
    first = res.records[0]
    assert (first.iso_year, first.iso_week, first.week_start.isoformat()) == (2025, 1, "2024-12-30")
    assert first.piglets_born is None  # column absent -> missing, not zero


def test_week_without_year_is_an_error():
    res = parse_weekly_production_csv(FIXTURES / "2025_dead_piglets_0_8.csv")
    assert not res.can_commit and _codes(res) == {"missing_year"}


def test_semicolon_week_start_aliases_and_validation(tmp_path):
    p = _write(tmp_path, "﻿Week start;Piglets born;Piglets weaned;Comment\n"
                         "06.01.2025;50;45;ok\n"
                         "2025-01-13;-1;;\n"
                         "2025-01-15;10;9;\n"
                         "06.01.2025;1;1;\n")
    res = parse_weekly_production_csv(p)
    assert [(r.iso_week, r.piglets_born, r.piglets_weaned) for r in res.records] == [
        (2, 50, 45), (3, None, None)]  # later duplicates of weeks 3 and 2 are rejected
    codes = _codes(res)
    assert {"ignored_columns", "invalid_count", "week_not_monday", "duplicate_week"} <= codes
    assert not res.can_commit
    assert res.records[0].week_start.isoformat() == "2025-01-06"


def test_week_start_must_match_iso_week(tmp_path):
    p = _write(tmp_path, "iso_year,iso_week,week_start,farrowings\n2025,3,2025-01-06,4\n2025,54,,1\n")
    res = parse_weekly_production_csv(p)
    assert {"week_number_mismatch", "invalid_week"} <= _codes(res)
    assert res.records == []


def test_csv_without_data_columns_or_rows(tmp_path):
    assert "missing_columns" in _codes(parse_weekly_production_csv(_write(tmp_path, "iso_year,iso_week\n2025,1\n")))
    assert "no_records" in _codes(parse_weekly_production_csv(_write(tmp_path, "iso_year,iso_week,farrowings\n")))
    assert "invalid_csv" in _codes(parse_weekly_production_csv(_write(tmp_path, "")))
    latin = _write(tmp_path, "week_start,farrowings\n2025-01-06,4 \xe9\n", encoding="latin-1")
    assert "invalid_csv" in _codes(parse_weekly_production_csv(latin))


def test_expenses_csv_with_decimal_comma_and_labels(tmp_path):
    p = _write(tmp_path, "month;category;amount;description\n"
                         "January;Food;1.234,50;feed delivery\n"
                         "1;labour;800;\n"
                         "2;Gizmos;10;\n")
    res = parse_expenses_csv(p, year=2025, currency="EUR")
    assert res.can_commit
    assert [(r.month, r.category_code, r.amount, r.source_label) for r in res.records] == [
        (1, "feed", Decimal("1234.50"), "feed delivery"),
        (1, "labour", Decimal("800"), "labour"),
        (2, "unclassified", Decimal("10"), "Gizmos"),
    ]
    assert {"unclassified_expense", "missing_category"} <= _codes(res)


def test_expenses_csv_row_errors(tmp_path):
    p = _write(tmp_path, "year,month,category,amount,currency\n"
                         "2024,1,feed,10,EUR\n"
                         "2025,13,feed,10,EUR\n"
                         "2025,2,feed,abc,EUR\n"
                         "2025,3,feed,-5,EUR\n"
                         "2025,4,feed,5,USD\n")
    res = parse_expenses_csv(p, year=2025, currency="EUR")
    assert res.records == []
    assert {"year_mismatch", "invalid_month", "invalid_amount", "currency_mismatch"} <= _codes(res)
    assert "missing_columns" in _codes(parse_expenses_csv(_write(tmp_path, "month,amount\n1,2\n"), year=2025))


def test_cli_parse_csv():
    resp, code = run(json.dumps({"command": "parse", "kind": "weekly_production", "format": "csv",
                                 "path": str(FIXTURES / "2025_dead_piglets_0_8.csv"), "year": 2025}))
    assert code == 0 and resp["can_commit"]
    assert resp["columns"] == ["dead_piglets_0_8"]
    assert resp["records"][0]["dead_piglets_0_8"] == 5
    resp, code = run(json.dumps({"command": "parse", "kind": "weekly_production", "format": "pdf", "path": "x"}))
    assert code == 2 and "Unknown file format" in resp["error"]
