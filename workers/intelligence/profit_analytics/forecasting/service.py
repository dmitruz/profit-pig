"""Pick the model by backtest, forecast, and attach an 80% range from the backtest errors."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

from .backtest import BacktestResult, mase, quantile, walk_forward
from .models import Model, MovingAverage, default_models
from .series import TARGETS, build_series

MIN_TRAIN_WEEKS = 20  # weeks of history before the first backtest origin
MIN_RESIDUALS = 5  # backtest errors per horizon needed for a range
MASE_GATE = 0.9  # a model must beat 'same as last week' by 10% to be trusted
LOWER_Q, UPPER_Q = 0.1, 0.9  # 80% range


@dataclass
class ModelScore:
    model: str
    label: str
    mase: float | None
    mae: float | None
    wape: float | None
    bias: float | None
    mae_by_h: list[float | None]
    coverage: float | None = None

    def to_dict(self) -> dict[str, Any]:
        r = lambda v: None if v is None else round(v, 3)  # noqa: E731
        return {
            "model": self.model, "label": self.label, "mase": r(self.mase), "mae": r(self.mae),
            "wape": r(self.wape), "bias": r(self.bias), "mae_by_h": [r(v) for v in self.mae_by_h],
            "coverage": r(self.coverage),
        }


@dataclass
class Point:
    week_start: date
    p10: float
    p50: float
    p90: float

    def to_dict(self) -> dict[str, Any]:
        iso = self.week_start.isocalendar()
        return {"week_start": self.week_start.isoformat(), "iso_year": iso.year, "iso_week": iso.week,
                "p10": round(self.p10, 1), "p50": round(self.p50, 1), "p90": round(self.p90, 1)}


@dataclass
class Forecast:
    target: str
    horizon: int
    status: str  # ok | baseline | not_enough_data
    weeks_of_history: int
    weeks_needed: int = 0
    model: str | None = None
    model_label: str | None = None
    points: list[Point] = field(default_factory=list)
    scores: list[ModelScore] = field(default_factory=list)
    explanation: dict[str, Any] = field(default_factory=dict)
    history: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "target": self.target, "horizon": self.horizon, "status": self.status,
            "weeks_of_history": self.weeks_of_history, "weeks_needed": self.weeks_needed,
            "model": self.model, "model_label": self.model_label,
            "points": [p.to_dict() for p in self.points],
            "scores": [s.to_dict() for s in self.scores],
            "explanation": self.explanation, "history": self.history,
            "settings": {"min_train_weeks": MIN_TRAIN_WEEKS, "mase_gate": MASE_GATE,
                         "interval": [LOWER_Q, UPPER_Q]},
        }


def _score(model: Model, bt: BacktestResult, naive: BacktestResult, horizon: int) -> ModelScore:
    return ModelScore(model.name, model.label, mase(bt, naive), bt.mae(), bt.wape(), bt.bias(),
                      [bt.mae(h) for h in range(1, horizon + 1)])


def _bands(bt: BacktestResult, horizon: int) -> list[tuple[float, float]]:
    """(q10, q90) of backtest errors per horizon. A horizon with too few errors borrows the
    widest band of the shorter horizons, so ranges never shrink as the horizon grows."""
    out: list[tuple[float, float]] = []
    for h in range(1, horizon + 1):
        res = bt.residuals(h)
        band = (quantile(res, LOWER_Q), quantile(res, UPPER_Q)) if len(res) >= MIN_RESIDUALS else None
        if out:
            prev = out[-1]
            band = prev if band is None else (min(band[0], prev[0]), max(band[1], prev[1]))
        out.append(band if band is not None else (0.0, 0.0))
    return out


def _coverage(bt: BacktestResult, bands: list[tuple[float, float]]) -> float | None:
    """Share of backtest actuals inside the range. In-sample (the same errors built the range),
    so it is optimistic; it should still land near 80%."""
    scored = [x for x in bt.errors if x.h <= len(bands)]
    if not scored:
        return None
    inside = sum(bands[x.h - 1][0] <= x.e <= bands[x.h - 1][1] for x in scored)
    return inside / len(scored)


def forecast(rows: Iterable[Mapping[str, Any]], target: str, horizon: int = 8,
             models: list[Model] | None = None) -> Forecast:
    if target not in TARGETS:
        raise ValueError(f"target must be one of {', '.join(TARGETS)}")
    if not 1 <= horizon <= 16:
        raise ValueError("horizon must be between 1 and 16 weeks")
    series = build_series(rows)
    n = len(series)
    observed = series.observed(target)
    needed = MIN_TRAIN_WEEKS + horizon
    history = [{"week_start": series.week_start(i).isoformat(), "value": v}
               for i, v in enumerate(series.values[target])]
    if observed < needed:
        return Forecast(target, horizon, "not_enough_data", observed, weeks_needed=needed - observed,
                        history=history)

    models = models or default_models()
    naive_model = models[0]
    backtests = {m.name: walk_forward(series, target, m, horizon, MIN_TRAIN_WEEKS) for m in models}
    naive_bt = backtests[naive_model.name]
    scores = [_score(m, backtests[m.name], naive_bt, horizon) for m in models]

    # Lowest MASE among the models that clear the gate; none → a plain moving average, flagged.
    passing = [(s, m) for s, m in zip(scores, models) if s.mase is not None and s.mase < MASE_GATE]
    if passing:
        score, chosen = min(passing, key=lambda sm: sm[0].mase)  # type: ignore[arg-type,return-value]
        status = "ok"
        chosen_bt = backtests[chosen.name]
    else:
        chosen = next((m for m in models if isinstance(m, MovingAverage)), MovingAverage(4))
        status = "baseline"
        chosen_bt = backtests.get(chosen.name) or walk_forward(series, target, chosen, horizon, MIN_TRAIN_WEEKS)

    bands = _bands(chosen_bt, horizon)
    for s in scores:
        s.coverage = _coverage(backtests[s.model], _bands(backtests[s.model], horizon))
    preds = chosen.predict(series, target, horizon)
    last = series.week_start(n - 1)
    points = [
        Point(last + timedelta(weeks=h), max(0.0, p + lo), max(0.0, p), max(0.0, p + hi))
        for h, (p, (lo, hi)) in enumerate(zip(preds, bands), start=1)
    ]
    return Forecast(target, horizon, status, observed, model=chosen.name, model_label=chosen.label,
                    points=points, scores=scores, explanation=chosen.explain(series, target),
                    history=history)
