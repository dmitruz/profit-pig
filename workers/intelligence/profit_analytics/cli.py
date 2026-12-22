"""JSON-over-stdio entry point used by the API (apps/api) to run calculations.

    echo '{"command": "kpis", ...}' | python -m profit_analytics.cli

Reads one JSON request from stdin, writes one JSON response to stdout. Interim transport for the
MVP (Architecture.md allows synchronous calls for small datasets); the same handlers can later sit
behind an SQS worker without changing the formulas.
"""

from __future__ import annotations

import json
import sys
from dataclasses import asdict
from decimal import Decimal, InvalidOperation
from typing import Any, Callable

from . import FORMULA_VERSION
from .kpis import FinancialInputs, ProductionTotals, SemenTotals, financial_kpis, production_kpis, semen_kpis
from .models import Issue, KpiResult
from .recommendations import FEED_SHARE_ALERT_PCT, Benchmark, recommend
from .reconciliation import pre_weaning_balance, weaner_balance
from .importers import (
    parse_expenses_csv,
    parse_expenses_xlsx,
    parse_weekly_production_csv,
    parse_weekly_production_xlsx,
)
from .importers.csv_tabular import WEEKLY_COUNT_FIELDS as WEEKLY_CSV_FIELDS
from .importers.production_xlsx import FLOW_FIELDS as WEEKLY_FLOW_FIELDS
from .forecasting import forecast as run_forecast
from .scenarios import feed_price_change, piglet_price_change


class RequestError(ValueError):
    pass


def _dec(v: Any, field: str) -> Decimal | None:
    if v is None:
        return None
    try:
        return Decimal(str(v))
    except InvalidOperation as e:
        raise RequestError(f"{field}: not a decimal: {v!r}") from e


def _int(v: Any, field: str) -> int | None:
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, int):
        raise RequestError(f"{field}: not an integer: {v!r}")
    return v


def _issue(i: Issue) -> dict[str, Any]:
    d = asdict(i)
    d["severity"] = i.severity.value
    return d


def _json_default(o: Any) -> Any:
    if isinstance(o, Decimal):
        return str(o)
    raise TypeError(f"not serialisable: {type(o).__name__}")


PRODUCTION_FIELDS = (
    "farrowings", "inseminations", "piglets_born", "dead_piglets_0_8", "piglets_weaned",
    "dead_weaners_9_35", "piglets_sold", "dead_sows", "culled_sows_sold",
)


def _benchmarks(raw: Any) -> dict[str, Benchmark] | None:
    """{"psy": {"lower": "26", "upper": "30", "target": null, "status": "provisional", "source": "..."}}.
    None (key absent) = library defaults; {} = no benchmarks at all."""
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise RequestError("benchmarks must be an object keyed by KPI code")
    out: dict[str, Benchmark] = {}
    for code, b in raw.items():
        if not isinstance(b, dict):
            raise RequestError(f"benchmarks.{code} must be an object")
        out[str(code)] = Benchmark(
            lower=_dec(b.get("lower"), f"benchmarks.{code}.lower"),
            upper=_dec(b.get("upper"), f"benchmarks.{code}.upper"),
            target=_dec(b.get("target"), f"benchmarks.{code}.target"),
            status=str(b.get("status") or "provisional"),
            source=b.get("source"),
        )
    return out


def _production(req: dict[str, Any]) -> tuple[ProductionTotals, list[KpiResult], list[Issue], dict[str, Any] | None]:
    p = req.get("production") or {}
    totals = ProductionTotals(
        **{f: _int(p.get(f), f) for f in PRODUCTION_FIELDS},
        average_sow_inventory=_dec(p.get("average_sow_inventory"), "average_sow_inventory"),
        sow_inventory_is_estimate=bool(p.get("sow_inventory_is_estimate", True)),
        total_feed_kg=_dec(p.get("total_feed_kg"), "total_feed_kg"),
    )
    issues: list[Issue] = []
    if None not in (totals.piglets_born, totals.dead_piglets_0_8, totals.piglets_weaned):
        if i := pre_weaning_balance(totals.piglets_born, totals.dead_piglets_0_8, totals.piglets_weaned):
            issues.append(i)
    if None not in (totals.piglets_weaned, totals.dead_weaners_9_35, totals.piglets_sold):
        if i := weaner_balance(totals.piglets_weaned, totals.dead_weaners_9_35, totals.piglets_sold,
                               _int(p.get("opening_weaner_inventory"), "opening_weaner_inventory"),
                               _int(p.get("closing_weaner_inventory"), "closing_weaner_inventory")):
            issues.append(i)
    benchmarks = _benchmarks(req.get("benchmarks"))
    ranges = None if benchmarks is None else {c: b.range for c, b in benchmarks.items() if b.range}
    kpis = production_kpis(totals, ranges)
    semen = req.get("semen")
    if semen is not None:
        kpis += semen_kpis(SemenTotals(
            doses_ordered=_int(semen.get("doses_ordered"), "semen.doses_ordered"),
            doses_used=_int(semen.get("doses_used"), "semen.doses_used"),
            semen_cost=_dec(semen.get("semen_cost"), "semen.semen_cost"),
            farrowings=totals.farrowings,
            piglets_born=totals.piglets_born,
            currency=str(semen.get("currency") or "EUR"),
        ))
    return totals, kpis, issues, semen


def handle_kpis(req: dict[str, Any]) -> dict[str, Any]:
    _, kpis, issues, _ = _production(req)
    return {"kpis": [k.to_dict() for k in kpis], "issues": [_issue(i) for i in issues]}


def handle_recommend(req: dict[str, Any]) -> dict[str, Any]:
    """Production + semen + financial KPIs, then the rule set. `benchmarks` is required here so the
    comparison ranges always come from the caller's single source (the API's benchmarks table)."""
    if not isinstance(req.get("benchmarks"), dict):
        raise RequestError("benchmarks is required for recommend")
    totals, kpis, issues, semen = _production(req)
    fin = req.get("financial")
    if fin is not None:
        kpis += financial_kpis(_financial_inputs(fin))
    semen = semen or {}
    recs = recommend(
        kpis=kpis,
        issues=issues,
        totals=totals,
        benchmarks=_benchmarks(req["benchmarks"]) or {},
        semen_doses_ordered=_int(semen.get("doses_ordered"), "semen.doses_ordered"),
        semen_cost=_dec(semen.get("semen_cost"), "semen.semen_cost"),
        currency=str(semen.get("currency") or (fin or {}).get("currency") or "EUR"),
        feed_share_alert_pct=_dec(req.get("feed_share_alert_pct"), "feed_share_alert_pct") or FEED_SHARE_ALERT_PCT,
    )
    return {
        "recommendations": [r.to_dict() for r in recs],
        "kpis": [k.to_dict() for k in kpis],
        "issues": [_issue(i) for i in issues],
    }


def _financial_inputs(f: dict[str, Any]) -> FinancialInputs:
    expenses = {str(k): _dec(v, f"expenses_by_category.{k}") for k, v in (f.get("expenses_by_category") or {}).items()}
    return FinancialInputs(
        piglet_sales_revenue=_dec(f.get("piglet_sales_revenue"), "piglet_sales_revenue"),
        sow_sales_revenue=_dec(f.get("sow_sales_revenue"), "sow_sales_revenue"),
        other_revenue=_dec(f.get("other_revenue"), "other_revenue"),
        expenses_by_category=expenses,  # type: ignore[arg-type]
        piglets_sold=_int(f.get("piglets_sold"), "piglets_sold"),
        feed_cost=_dec(f.get("feed_cost"), "feed_cost"),
        feed_kg=_dec(f.get("feed_kg"), "feed_kg"),
        feed_usage_cost=_dec(f.get("feed_usage_cost"), "feed_usage_cost"),
        currency=str(f.get("currency") or "EUR"),
    )


def handle_economics(req: dict[str, Any]) -> dict[str, Any]:
    return {"kpis": [k.to_dict() for k in financial_kpis(_financial_inputs(req.get("financial") or {}))], "issues": []}


def handle_simulate(req: dict[str, Any]) -> dict[str, Any]:
    fin = _financial_inputs(req.get("financial") or {})
    kpis = {k.code: k for k in financial_kpis(fin)}
    surplus = kpis["operating_surplus"].value
    if surplus is None:
        raise RequestError("Baseline operating surplus is unavailable (revenue or expenses missing)")
    s = req.get("scenario") or {}
    kind = s.get("type")
    if kind == "feed_price_change":
        if fin.feed_cost is None:
            raise RequestError("Baseline feed cost is unavailable")
        result = feed_price_change(surplus, fin.feed_cost, _dec(s.get("change_pct"), "change_pct"))
    elif kind == "piglet_price_change":
        if fin.piglets_sold is None:
            raise RequestError("Piglets sold is unavailable")
        result = piglet_price_change(surplus, fin.piglets_sold, _dec(s.get("change_per_piglet"), "change_per_piglet"))
    else:
        raise RequestError(f"Unknown scenario type {kind!r}")
    return {"scenario": asdict(result), "issues": []}


def handle_parse(req: dict[str, Any]) -> dict[str, Any]:
    """Parse an uploaded file (xlsx workbook or flat CSV) into a preview: records + validation issues.
    Nothing is persisted here."""
    path = req.get("path")
    if not isinstance(path, str) or not path:
        raise RequestError("path is required")
    kind = req.get("kind")
    fmt = req.get("format") or "xlsx"
    if fmt not in ("xlsx", "csv"):
        raise RequestError(f"Unknown file format {fmt!r}")
    year = _int(req.get("year"), "year")
    try:
        if kind == "weekly_production":
            result = (parse_weekly_production_csv(path, default_year=year) if fmt == "csv"
                      else parse_weekly_production_xlsx(path))
            records = [
                {**asdict(r), "week_start": r.week_start.isoformat()} for r in result.records
            ]
            columns = (
                [f for f in WEEKLY_CSV_FIELDS if any(getattr(r, f) is not None for r in result.records)]
                if fmt == "csv" else [*WEEKLY_FLOW_FIELDS, "pregnant_sows", "weaner_inventory"]
            )
        elif kind == "expenses":
            if year is None:
                raise RequestError("year is required for expenses")
            currency = str(req.get("currency") or "EUR")
            result = (parse_expenses_csv(path, year=year, currency=currency) if fmt == "csv"
                      else parse_expenses_xlsx(path, year=year, currency=currency))
            records = [{**asdict(r), "amount": str(r.amount)} for r in result.records]
            columns = ["month", "category_code", "amount"]
        else:
            raise RequestError(f"Unknown import kind {kind!r}")
    except RequestError:
        raise
    except Exception as e:  # unreadable / not an xlsx workbook
        raise RequestError(f"Cannot read {fmt} file: {type(e).__name__}") from e
    return {
        "records": records,
        "columns": columns,
        "issues": [_issue(i) for i in result.issues],
        "can_commit": result.can_commit,
    }


def handle_forecast(req: dict[str, Any]) -> dict[str, Any]:
    """Weekly forecast for one target with an 80% range, picked by walk-forward backtest.
    `weeks`: [{"week_start": "2025-01-06", "inseminations": 5, "farrowings": 4, ...}], nulls allowed."""
    weeks = req.get("weeks")
    if not isinstance(weeks, list) or not all(isinstance(w, dict) for w in weeks):
        raise RequestError("weeks must be a list of objects")
    horizon = _int(req.get("horizon", 8), "horizon")
    try:
        result = run_forecast(weeks, str(req.get("target") or ""), horizon if horizon is not None else 8)
    except ValueError as e:
        raise RequestError(str(e)) from e
    return {"forecast": result.to_dict()}


def handle_ping(req: dict[str, Any]) -> dict[str, Any]:
    """Readiness check used by the API's /health/ready."""
    return {}


HANDLERS: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {
    "ping": handle_ping,
    "kpis": handle_kpis,
    "economics": handle_economics,
    "simulate": handle_simulate,
    "parse": handle_parse,
    "recommend": handle_recommend,
    "forecast": handle_forecast,
}


def run(raw: str) -> tuple[dict[str, Any], int]:
    try:
        req = json.loads(raw)
        if not isinstance(req, dict):
            raise RequestError("Request must be a JSON object")
        handler = HANDLERS.get(req.get("command"))
        if handler is None:
            raise RequestError(f"Unknown command {req.get('command')!r}")
        return {"ok": True, "formula_version": FORMULA_VERSION, **handler(req)}, 0
    except (RequestError, json.JSONDecodeError) as e:
        return {"ok": False, "error": str(e)}, 2


def main() -> int:
    response, code = run(sys.stdin.read())
    json.dump(response, sys.stdout, default=_json_default)
    return code


if __name__ == "__main__":
    raise SystemExit(main())
