# Forecasting

`GET /api/v1/farms/:farmId/forecast?target=piglets_weaned&horizon=8` returns a weekly forecast for the
next 1–16 weeks with an 80% range. Targets: `piglets_weaned`, `piglets_sold`, `piglets_born`, `farrowings`.
The Overview page shows it in the "Next 8 weeks" card.

## How it works

All of it lives in `workers/intelligence/profit_analytics/forecasting` (no extra dependencies):

1. **History**: every recorded week of the farm, as a continuous weekly series. Missing weeks stay
   missing, never zero.
2. **Candidates**, simplest first:
   - `naive`: same as last week (the benchmark);
   - `moving_average`: mean of the last 4 weeks;
   - `ets`: simple exponential smoothing, ETS(A,N,N), alpha by the smallest one-step error;
   - `biological`: target = ratio × upstream value `lag` weeks earlier while that upstream week is already
     recorded (insemination → 16 wk → farrowing; born → weaned; weaned → sold), exponential smoothing
     beyond. The lag is the one with the strongest correlation in the farm's history.
3. **Walk-forward backtest**: after 20 weeks of history, forecast 1..H weeks ahead from every week,
   compare with what was recorded.
4. **Choice**: the model with the lowest MASE (MAE ÷ MAE of naive on the same points) if it is below 0.9.
   Otherwise a 4-week average with `status: "baseline"`.
5. **Range**: forecast + the 10th and 90th percentile of the chosen model's backtest errors at each horizon.

With fewer than 20 + H recorded weeks the response is `status: "not_enough_data"` with `weeks_needed`.

## 2025 dataset

See `workers/intelligence/notebooks/01_forecasting_2025.ipynb`. On that farm piglets are weaned 3 weeks
after birth (r = 0.97), so the sow-cycle model forecasts weaning 1–3 weeks ahead within ~2 piglets
(naive: ~10). Over 8 weeks its MASE is 0.65. Born and sold go to the 4-week average (MASE ≈ 0.85);
farrowings do not beat naive and are shown as a flagged baseline. Weekly sold values in that file do not
add up to the confirmed annual total (2,872 vs 2,678), so sold accuracy figures are indicative only.

Not stored: the forecast is recomputed on each request (milliseconds for one farm).
