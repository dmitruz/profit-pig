"""Forecast models, simplest first. Each sees only the history it is given (no peeking ahead)."""

from __future__ import annotations

from dataclasses import dataclass, field
from statistics import fmean

from .series import Values, WeeklySeries


def _observed(values: Values) -> list[float]:
    return [v for v in values if v is not None]


class Model:
    name = "model"
    label = "Model"

    def predict(self, history: WeeklySeries, target: str, horizon: int) -> list[float]:
        raise NotImplementedError

    def explain(self, history: WeeklySeries, target: str) -> dict[str, object]:
        """Parameters behind the forecast, for the 'why this number' line in the UI."""
        return {}


class Naive(Model):
    """Every future week = the last observed week. The benchmark every other model must beat."""

    name = "naive"
    label = "Same as last week"

    def predict(self, history: WeeklySeries, target: str, horizon: int) -> list[float]:
        obs = _observed(history.values[target])
        if not obs:
            raise ValueError(f"no observed values for {target}")
        return [obs[-1]] * horizon


@dataclass
class MovingAverage(Model):
    """Every future week = mean of the last `window` observed weeks."""

    window: int = 4
    name: str = field(default="moving_average", init=False)
    label: str = field(default="4-week average", init=False)

    def __post_init__(self) -> None:
        self.label = f"{self.window}-week average"

    def predict(self, history: WeeklySeries, target: str, horizon: int) -> list[float]:
        obs = _observed(history.values[target])
        if not obs:
            raise ValueError(f"no observed values for {target}")
        return [fmean(obs[-self.window:])] * horizon

    def explain(self, history: WeeklySeries, target: str) -> dict[str, object]:
        return {"window_weeks": self.window}


ALPHAS = tuple(round(0.05 * k, 2) for k in range(1, 20))  # 0.05 … 0.95


def ses_fit(values: Values) -> tuple[float, float]:
    """Simple exponential smoothing, ETS(A,N,N): returns (level, alpha).

    alpha is picked from a grid by the smallest one-step-ahead squared error; missing weeks
    leave the level unchanged. Fewer than 3 observations → plain mean, alpha 0.
    """
    obs = _observed(values)
    if not obs:
        raise ValueError("no observed values")
    if len(obs) < 3:
        return fmean(obs), 0.0
    best: tuple[float, float, float] | None = None  # (sse, alpha, level)
    for a in ALPHAS:
        level, sse = obs[0], 0.0
        for y in obs[1:]:
            sse += (y - level) ** 2
            level += a * (y - level)
        if best is None or sse < best[0]:
            best = (sse, a, level)
    assert best is not None
    return best[2], best[1]


class SimpleExpSmoothing(Model):
    """ETS(A,N,N): a weighted average where recent weeks count more. Flat forecast."""

    name = "ets"
    label = "Exponential smoothing"

    def predict(self, history: WeeklySeries, target: str, horizon: int) -> list[float]:
        level, _ = ses_fit(history.values[target])
        return [level] * horizon

    def explain(self, history: WeeklySeries, target: str) -> dict[str, object]:
        level, alpha = ses_fit(history.values[target])
        return {"level": round(level, 2), "alpha": alpha}


@dataclass(frozen=True)
class Stage:
    """target(week t) ≈ ratio × source(week t − lag). The lag is searched within `lags`."""

    target: str
    source: str
    lags: tuple[int, ...]
    default_lag: int
    meaning: str


# The sow cycle, upstream first. Lags in weeks.
STAGES: dict[str, Stage] = {
    "farrowings": Stage("farrowings", "inseminations", (16,), 16,
                        "farrowing rate: farrowings per insemination 16 weeks earlier (114-day gestation)"),
    "piglets_born": Stage("piglets_born", "farrowings", (0,), 0,
                          "piglets born per farrowing"),
    "piglets_weaned": Stage("piglets_weaned", "piglets_born", (2, 3, 4, 5), 4,
                            "share of piglets born that are weaned (weaning age = lag)"),
    "piglets_sold": Stage("piglets_sold", "piglets_weaned", tuple(range(3, 11)), 7,
                          "share of weaned piglets sold (time in the weaner unit = lag)"),
}


def _pearson(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 3:
        return None
    mx, my = fmean(xs), fmean(ys)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx = sum((x - mx) ** 2 for x in xs)
    syy = sum((y - my) ** 2 for y in ys)
    if sxx == 0 or syy == 0:
        return None
    return sxy / (sxx * syy) ** 0.5


def _pairs(target: Values, source: Values, lag: int) -> list[tuple[float, float]]:
    """(source[t-lag], target[t]) for weeks where both are observed."""
    return [
        (s, y)
        for t, y in enumerate(target)
        if y is not None and t - lag >= 0 and (s := source[t - lag]) is not None
    ]


@dataclass
class BiologicalCycle(Model):
    """Piglets coming out in the next few weeks are already 'in the pipeline'.

    insemination → (16 wk) farrowing → born per farrowing → (lag) weaned → (lag) sold.
    For a future week t the target is ratio × the upstream value recorded `lag` weeks earlier,
    as long as that week is already in the history (the known pipeline). Beyond the pipeline the
    model does not chain guesses on guesses: it falls back to exponential smoothing of the target.

    The ratio is the sum-ratio over the last `ratio_window` weeks. The lag is the one with the
    strongest correlation in the history (needs `min_pairs_for_lag` pairs, else the biological
    default), so a farm that weans at 3 weeks gets a 3-week lag.
    """

    ratio_window: int = 8
    min_pairs_for_lag: int = 12
    min_pairs: int = 4
    name: str = field(default="biological", init=False)
    label: str = field(default="Sow-cycle model", init=False)

    def _lag(self, history: WeeklySeries, stage: Stage) -> int:
        if len(stage.lags) == 1:
            return stage.lags[0]
        tgt, src = history.values[stage.target], history.values[stage.source]
        best: tuple[float, int] | None = None
        for lag in stage.lags:
            pairs = _pairs(tgt, src, lag)
            if len(pairs) < self.min_pairs_for_lag:
                continue
            r = _pearson([p[0] for p in pairs], [p[1] for p in pairs])
            if r is not None and (best is None or r > best[0]):
                best = (r, lag)
        return best[1] if best else stage.default_lag

    def _step(self, history: WeeklySeries, target: str) -> tuple[Stage, int, float] | None:
        stage = STAGES[target]
        lag = self._lag(history, stage)
        pairs = _pairs(history.values[target], history.values[stage.source], lag)[-self.ratio_window:]
        if len(pairs) < self.min_pairs:
            return None
        denom = sum(p[0] for p in pairs)
        return (stage, lag, sum(p[1] for p in pairs) / denom) if denom > 0 else None

    def predict(self, history: WeeklySeries, target: str, horizon: int) -> list[float]:
        n = len(history)
        step = self._step(history, target)
        smoothed: float | None = None
        out: list[float] = []
        for h in range(1, horizon + 1):
            t = n - 1 + h
            upstream = None
            if step is not None and 0 <= t - step[1] < n:
                upstream = history.values[step[0].source][t - step[1]]
            if upstream is not None:
                out.append(step[2] * upstream)  # type: ignore[index]
            else:
                if smoothed is None:
                    smoothed = ses_fit(history.values[target])[0]
                out.append(smoothed)
        return out

    def explain(self, history: WeeklySeries, target: str) -> dict[str, object]:
        step = self._step(history, target)
        if step is None:
            return {"pipeline_weeks": 0}
        stage, lag, ratio = step
        return {"source": stage.source, "lag_weeks": lag, "ratio": round(ratio, 4),
                "meaning": stage.meaning, "pipeline_weeks": lag,
                "beyond_pipeline": "exponential smoothing"}


def default_models() -> list[Model]:
    """Candidates in order of complexity; the naive model is always first (the benchmark)."""
    return [Naive(), MovingAverage(4), SimpleExpSmoothing(), BiologicalCycle()]
