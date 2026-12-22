"""Weekly forecasting for one farm (see docs/forecasting.md).

Small-data methods only: with ~52 weekly points per series, simple models validated by a
walk-forward backtest beat heavy ML. Every model is compared against the naive forecast and
every forecast carries an 80% range built from the model's own backtest errors.
"""

from .backtest import BacktestResult, walk_forward
from .models import BiologicalCycle, Model, MovingAverage, Naive, SimpleExpSmoothing, default_models
from .series import TARGETS, WeeklySeries, build_series
from .service import Forecast, forecast

__all__ = [
    "TARGETS", "BacktestResult", "BiologicalCycle", "Forecast", "Model", "MovingAverage", "Naive",
    "SimpleExpSmoothing", "WeeklySeries", "build_series", "default_models", "forecast", "walk_forward",
]
