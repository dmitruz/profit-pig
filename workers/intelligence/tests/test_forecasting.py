"""Forecasting on the 2025 regression dataset + small synthetic cases with known answers."""

from dataclasses import asdict
from datetime import date, timedelta

import pytest

from profit_analytics.cli import run
from profit_analytics.forecasting import (
    BiologicalCycle, MovingAverage, Naive, SimpleExpSmoothing, build_series, forecast, walk_forward,
)
from profit_analytics.forecasting.backtest import mase, quantile
from profit_analytics.forecasting.models import ses_fit
from profit_analytics.importers import parse_weekly_production_xlsx

MONDAY = date(2025, 1, 6)


def _rows(**series):
    n = len(next(iter(series.values())))
    return [{"week_start": (MONDAY + timedelta(weeks=i)).isoformat(), **{k: v[i] for k, v in series.items()}}
            for i in range(n)]


@pytest.fixture
def weeks_2025(production_xlsx):
    return [asdict(w) for w in parse_weekly_production_xlsx(production_xlsx).records]


def test_build_series_keeps_gaps_as_missing_not_zero():
    rows = _rows(piglets_weaned=[40, 50, 60])
    del rows[1]
    s = build_series(rows)
    assert len(s) == 3 and s.values["piglets_weaned"] == [40.0, None, 60.0]
    with pytest.raises(ValueError, match="Monday"):
        build_series([{"week_start": "2025-01-07", "piglets_weaned": 1}])


def test_simple_models():
    s = build_series(_rows(piglets_weaned=[10, 20, 30, None, 50]))
    assert Naive().predict(s, "piglets_weaned", 2) == [50.0, 50.0]
    assert MovingAverage(2).predict(s, "piglets_weaned", 1) == [40.0]  # last two observed: 30, 50
    level, alpha = ses_fit([5.0] * 10)
    assert level == 5.0 and 0 < alpha < 1
    assert SimpleExpSmoothing().predict(build_series(_rows(piglets_weaned=[7] * 6)), "piglets_weaned", 3) == [7.0] * 3


def test_biological_model_uses_the_known_pipeline_then_smooths():
    # weaned = 0.8 × born three weeks earlier, exactly
    born = [50, 60, 70, 55, 65, 75, 60, 70, 80, 52, 62, 72, 58, 68, 78, 54, 64, 74]
    weaned = [None, None, None] + [0.8 * b for b in born[:-3]]
    s = build_series(_rows(piglets_born=born, piglets_weaned=weaned))
    model = BiologicalCycle()
    pred = model.predict(s, "piglets_weaned", 4)
    assert pred[:3] == pytest.approx([0.8 * b for b in born[-3:]])  # born already recorded
    assert pred[3] == pytest.approx(ses_fit(s.values["piglets_weaned"])[0])  # beyond the pipeline
    assert model.explain(s, "piglets_weaned")["lag_weeks"] == 3


def test_walk_forward_never_sees_the_future():
    seen = []

    class Spy(Naive):
        def predict(self, history, target, horizon):
            seen.append(len(history))
            return super().predict(history, target, horizon)

    s = build_series(_rows(piglets_weaned=list(range(30))))
    bt = walk_forward(s, "piglets_weaned", Spy(), horizon=4, min_train=20)
    assert seen == list(range(20, 30))
    assert all(e.origin + e.h < 30 and e.origin < 29 for e in bt.errors)
    assert bt.mae(1) == 1.0 and bt.mae(4) == 4.0  # linear series: naive lags by h
    assert mase(bt, bt) == 1.0


def test_quantile_matches_numpy_default():
    assert quantile([1, 2, 3, 4], 0.1) == pytest.approx(1.3)
    assert quantile([5], 0.9) == 5


def test_not_enough_data_says_how_many_weeks_are_missing():
    f = forecast(_rows(piglets_weaned=[40] * 10), "piglets_weaned", horizon=8)
    assert f.status == "not_enough_data" and f.weeks_needed == 18 and not f.points


def test_2025_weaning_forecast_uses_the_sow_cycle_and_beats_naive(weeks_2025):
    f = forecast(weeks_2025, "piglets_weaned", horizon=8)
    assert f.status == "ok" and f.model == "biological"
    scores = {s.model: s for s in f.scores}
    assert scores["biological"].mase < 0.75
    # weaning age on this farm is 3 weeks: the next 3 weeks come from piglets already born
    assert f.explanation["lag_weeks"] == 3
    assert scores["biological"].mae_by_h[0] < 3 < scores["naive"].mae_by_h[0]
    # week 1 of 2026 = 0.7975 (survival over the last 8 weeks) × 48 born in week 50 of 2025
    p = f.points[0]
    assert (p.week_start, round(p.p50, 1)) == (date(2025, 12, 29), 38.3)
    assert all(pt.p10 <= pt.p50 <= pt.p90 for pt in f.points)
    widths = [pt.p90 - pt.p10 for pt in f.points]
    assert widths[3] > widths[0]  # the range widens once the pipeline runs out


def test_2025_farrowings_fall_back_to_a_flagged_baseline(weeks_2025):
    # farrowings in this file barely depend on inseminations 16 weeks earlier → nothing beats naive by 10%
    f = forecast(weeks_2025, "farrowings", horizon=4)
    assert f.status == "baseline" and f.model == "moving_average"


def test_cli_forecast_command(weeks_2025):
    weeks = [{k: w[k] for k in ("inseminations", "farrowings", "piglets_born", "piglets_weaned", "piglets_sold")}
             | {"week_start": w["week_start"].isoformat()} for w in weeks_2025]
    resp, code = run(__import__("json").dumps({"command": "forecast", "target": "piglets_weaned", "horizon": 6,
                                                "weeks": weeks}))
    assert code == 0 and resp["ok"]
    fc = resp["forecast"]
    assert fc["model"] == "biological" and len(fc["points"]) == 6 and len(fc["history"]) == 52
    assert fc["points"][0] == {"week_start": "2025-12-29", "iso_year": 2026, "iso_week": 1,
                               "p10": fc["points"][0]["p10"], "p50": 38.3, "p90": fc["points"][0]["p90"]}

    bad, code = run('{"command": "forecast", "target": "revenue", "weeks": []}')
    assert code == 2 and "target must be one of" in bad["error"]
