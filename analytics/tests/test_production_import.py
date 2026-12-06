from datetime import date

from profit_analytics.importers import parse_weekly_production_xlsx


def test_parses_52_iso_weeks(production_xlsx):
    result = parse_weekly_production_xlsx(production_xlsx)
    assert result.can_commit
    assert len(result.records) == 52
    first, last = result.records[0], result.records[-1]
    # Week 1 of ISO year 2025 starts on Monday 30.12.2024
    assert (first.iso_year, first.iso_week, first.week_start) == (2025, 1, date(2024, 12, 30))
    assert (last.iso_year, last.iso_week) == (2025, 52)


def test_annual_totals_match_source(production_xlsx):
    recs = parse_weekly_production_xlsx(production_xlsx).records
    assert sum(r.farrowings for r in recs) == 238
    assert sum(r.inseminations for r in recs) == 260
    assert sum(r.piglets_born for r in recs) == 3635
    # Weekly rows do NOT add up to the recorded totals for these two fields (see next test)
    assert sum(r.piglets_weaned for r in recs) == 2971
    assert sum(r.piglets_sold for r in recs) == 2872
    assert sum(r.dead_sows for r in recs) == 6
    assert sum(r.culled_sows_sold for r in recs) == 13


def test_flags_period_and_annual_total_mismatches(production_xlsx):
    """Known inconsistencies in the 2025 source file. Values are reported, never changed."""
    issues = parse_weekly_production_xlsx(production_xlsx).issues
    mismatches = {(i.location, i.details["field"]) for i in issues if i.code == "total_mismatch"}
    assert ("row 69 (annual total)", "piglets_sold") in mismatches
    assert ("row 69 (annual total)", "piglets_weaned") in mismatches
    assert ("row 20 (Period 3 Total)", "piglets_weaned") in mismatches
    assert all(f in ("piglets_sold", "piglets_weaned") for _, f in mismatches)
    assert len(mismatches) == 9


def test_dead_piglets_fixture_matches_documented_total(dead_piglets_by_week):
    assert len(dead_piglets_by_week) == 52
    assert sum(dead_piglets_by_week.values()) == 689
