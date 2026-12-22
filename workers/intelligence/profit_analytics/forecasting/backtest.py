"""Walk-forward (expanding window) backtest: train on weeks 0..t, forecast t+1..t+H, slide t."""

from __future__ import annotations

from dataclasses import dataclass, field
from statistics import fmean

from .models import Model
from .series import WeeklySeries


@dataclass(frozen=True)
class Error:
    origin: int  # last week index the model saw
    h: int  # 1 = next week
    forecast: float
    actual: float

    @property
    def e(self) -> float:
        return self.actual - self.forecast


@dataclass
class BacktestResult:
    model: str
    target: str
    horizon: int
    errors: list[Error] = field(default_factory=list)

    def by_h(self, h: int) -> list[Error]:
        return [x for x in self.errors if x.h == h]

    def mae(self, h: int | None = None) -> float | None:
        errs = self.errors if h is None else self.by_h(h)
        return fmean(abs(x.e) for x in errs) if errs else None

    def bias(self, h: int | None = None) -> float | None:
        """Mean (actual − forecast): > 0 means the model under-forecasts."""
        errs = self.errors if h is None else self.by_h(h)
        return fmean(x.e for x in errs) if errs else None

    def wape(self) -> float | None:
        """Σ|e| / Σ actual. Unlike MAPE it does not blow up on weeks with zero actuals."""
        total = sum(x.actual for x in self.errors)
        return sum(abs(x.e) for x in self.errors) / total if total > 0 else None

    def residuals(self, h: int) -> list[float]:
        return [x.e for x in self.by_h(h)]


def walk_forward(series: WeeklySeries, target: str, model: Model, horizon: int, min_train: int) -> BacktestResult:
    """Every origin from min_train-1 to the second-to-last week; only weeks with an observed actual
    are scored. A model that cannot forecast at an origin (e.g. no data yet) skips that origin."""
    result = BacktestResult(model.name, target, horizon)
    actual = series.values[target]
    n = len(series)
    for origin in range(min_train - 1, n - 1):
        history = series.head(origin + 1)
        steps = min(horizon, n - 1 - origin)
        try:
            preds = model.predict(history, target, steps)
        except ValueError:
            continue
        for h, p in enumerate(preds, start=1):
            a = actual[origin + h]
            if a is not None:
                result.errors.append(Error(origin, h, p, a))
    return result


def mase(model: BacktestResult, naive: BacktestResult) -> float | None:
    """MAE of the model ÷ MAE of the naive forecast on the same (origin, h) pairs.
    < 1: better than 'same as last week'; ≥ 1: no better."""
    ref = {(x.origin, x.h): abs(x.e) for x in naive.errors}
    pairs = [(abs(x.e), ref[(x.origin, x.h)]) for x in model.errors if (x.origin, x.h) in ref]
    if not pairs:
        return None
    denom = sum(p[1] for p in pairs)
    return sum(p[0] for p in pairs) / denom if denom > 0 else None


def quantile(values: list[float], q: float) -> float:
    """Linear-interpolated sample quantile (same as numpy's default)."""
    if not values:
        raise ValueError("no values")
    s = sorted(values)
    pos = (len(s) - 1) * q
    lo = int(pos)
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)
