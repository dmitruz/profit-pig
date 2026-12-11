import json

from profit_analytics.cli import run

TOTALS_2025 = {
    "farrowings": 238, "inseminations": 260, "piglets_born": 3635, "dead_piglets_0_8": 689,
    "piglets_weaned": 2977, "dead_weaners_9_35": 313, "piglets_sold": 2678, "dead_sows": 6,
    "culled_sows_sold": 13, "average_sow_inventory": "100", "sow_inventory_is_estimate": True,
}


def _call(req):
    resp, code = run(json.dumps(req))
    return json.loads(json.dumps(resp, default=str)), code


def test_kpis_command_returns_2025_values_and_reconciliation_issues():
    resp, code = _call({"command": "kpis", "production": TOTALS_2025})
    assert code == 0 and resp["ok"]
    kpis = {k["code"]: k for k in resp["kpis"]}
    assert kpis["psy"]["value"] == "26.78"
    assert kpis["psy"]["data_quality_status"] == "provisional"
    assert kpis["feed_kg_per_piglet_sold"]["value"] is None  # no feed data -> missing, not zero
    assert {i["code"] for i in resp["issues"]} == {"pre_weaning_balance", "weaner_balance"}


def test_economics_and_simulation():
    fin = {
        "piglet_sales_revenue": "150000", "sow_sales_revenue": "5000", "other_revenue": "0",
        "expenses_by_category": {"feed": "100000", "other": "25000"}, "piglets_sold": 2500, "feed_cost": "100000",
    }
    resp, _ = _call({"command": "economics", "financial": fin})
    assert {k["code"]: k["value"] for k in resp["kpis"]}["operating_surplus"] == "30000.00"

    sim, code = _call({"command": "simulate", "financial": fin, "scenario": {"type": "feed_price_change", "change_pct": "10"}})
    assert code == 0
    assert sim["scenario"]["scenario_operating_surplus"] == "20000.00"


def test_errors_are_reported_not_raised():
    for req in ({"command": "nope"}, {"command": "kpis", "production": {"farrowings": "x"}}, [1]):
        resp, code = _call(req)
        assert code == 2 and not resp["ok"] and resp["error"]
    resp, code = run("not json")
    assert code == 2


def test_simulation_needs_baseline():
    resp, code = _call({"command": "simulate", "financial": {}, "scenario": {"type": "feed_price_change", "change_pct": "5"}})
    assert code == 2 and "surplus" in resp["error"]


def test_parse_weekly_production_preview(production_xlsx):
    resp, code = _call({"command": "parse", "kind": "weekly_production", "path": str(production_xlsx)})
    assert code == 0 and resp["can_commit"]
    assert len(resp["records"]) == 52
    assert resp["records"][0]["week_start"] == "2024-12-30"
    assert any(i["code"] == "total_mismatch" for i in resp["issues"])


def test_parse_expenses_preview(expenses_xlsx):
    resp, code = _call({"command": "parse", "kind": "expenses", "path": str(expenses_xlsx), "year": 2025})
    assert code == 0
    assert sum(float(r["amount"]) for r in resp["records"]) == 128071
    assert resp["records"][0]["month"] == 1
    assert {i["code"] for i in resp["issues"]} >= {"missing_category", "expense_month_total"}


def test_parse_rejects_non_workbook(tmp_path):
    bad = tmp_path / "x.xlsx"
    bad.write_text("not a zip")
    resp, code = _call({"command": "parse", "kind": "weekly_production", "path": str(bad)})
    assert code == 2 and "Cannot read xlsx file" in resp["error"]


def test_semen_kpis_in_kpis_command():
    resp, _ = _call({"command": "kpis", "production": TOTALS_2025,
                     "semen": {"doses_ordered": 300, "doses_used": 270, "semen_cost": "4250.00"}})
    k = {x["code"]: x for x in resp["kpis"]}
    assert k["semen_doses_wasted"]["value"] == "30"
    assert k["semen_wastage_pct"]["value"] == "10.00"
    assert k["semen_cost_per_farrowing"]["value"] == "17.86"  # 4250 / 238
    assert k["semen_cost_per_piglet_born"]["value"] == "1.17"  # 4250 / 3635


def test_feed_cost_per_kg_uses_feed_usage_scope_only():
    fin = {"expenses_by_category": {"feed": "75616"}, "feed_cost": "75616", "feed_kg": "293094", "feed_usage_cost": "73273.50"}
    resp, _ = _call({"command": "economics", "financial": fin})
    k = {x["code"]: x for x in resp["kpis"]}
    assert k["feed_cost_per_kg"]["value"] == "0.2500"
    resp, _ = _call({"command": "economics", "financial": {**fin, "feed_usage_cost": None}})
    assert {x["code"]: x for x in resp["kpis"]}["feed_cost_per_kg"]["value"] is None


def test_ping_reports_formula_version():
    resp, code = _call({"command": "ping"})
    assert code == 0 and resp["ok"] and resp["formula_version"]
