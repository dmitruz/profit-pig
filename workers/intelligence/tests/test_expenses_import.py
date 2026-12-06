from decimal import Decimal

from profit_analytics.importers import parse_expenses_xlsx


def test_totals_and_january_discrepancy(expenses_xlsx):
    result = parse_expenses_xlsx(expenses_xlsx, year=2025)
    assert result.can_commit
    assert {r.month for r in result.records} == set(range(1, 13))
    # January items add up to 9 766, the recorded SUM row says 9 765 -> annual 128 071 vs 128 070
    assert sum(r.amount for r in result.records) == Decimal(128071)
    flagged = {i.code: i.details["difference"] for i in result.issues
               if i.code in ("expense_month_total", "expense_annual_total")}
    assert flagged == {"expense_month_total": "-1", "expense_annual_total": "-1"}


def test_month_label_inside_block_is_used(expenses_xlsx):
    # February/March labels sit on the 4th/5th row of their blocks
    recs = parse_expenses_xlsx(expenses_xlsx, year=2025).records
    feb_rows = {r.source_row for r in recs if r.month == 2}
    assert len(feb_rows) == 11


def test_flags_unclassified_and_missing_categories(expenses_xlsx):
    result = parse_expenses_xlsx(expenses_xlsx, year=2025)
    unclassified = [r for r in result.records if r.category_code == "unclassified"]
    assert len(unclassified) == 1 and unclassified[0].month == 8
    missing = {(i.details["month"], i.details["category"]) for i in result.issues if i.code == "missing_category"}
    # August has an unlabelled row instead of 'other'; September has no veterinary/utilisation rows
    assert (9, "veterinary") in missing and (9, "utilisation") in missing
    assert (8, "other") in missing


def test_category_normalisation(expenses_xlsx):
    recs = parse_expenses_xlsx(expenses_xlsx, year=2025).records
    jan = {r.category_code: r.amount for r in recs if r.month == 1}
    assert jan["feed"] == Decimal(5661)
    assert jan["veterinary"] == Decimal(180)
