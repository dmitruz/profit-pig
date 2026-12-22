import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Forecast } from "@/lib/types";
import { explain, ForecastBody } from "./forecast-card";

const base: Forecast = {
  formulaVersion: "2026.12.0",
  target: "piglets_weaned",
  horizon: 2,
  status: "ok",
  weeks_of_history: 52,
  weeks_needed: 0,
  model: "biological",
  model_label: "Sow-cycle model",
  points: [
    { week_start: "2025-12-29", iso_year: 2026, iso_week: 1, p10: 36.3, p50: 38.3, p90: 40.8 },
    { week_start: "2026-01-05", iso_year: 2026, iso_week: 2, p10: 45.6, p50: 47.8, p90: 50.5 },
  ],
  scores: [
    { model: "naive", label: "Same as last week", mase: 1, mae: 9.7, wape: 0.17, bias: -3.5, mae_by_h: [9.9, 9.9], coverage: 0.84 },
    { model: "biological", label: "Sow-cycle model", mase: 0.65, mae: 6.3, wape: 0.11, bias: -2.9, mae_by_h: [1.8, 1.9], coverage: 0.82 },
  ],
  explanation: { source: "piglets_born", lag_weeks: 3, ratio: 0.7975 },
  history: [
    { week_start: "2025-12-15", value: 52 },
    { week_start: "2025-12-22", value: 43 },
  ],
};

describe("ForecastBody", () => {
  it("shows next week with its range, the reason and the checked accuracy", () => {
    render(<ForecastBody forecast={base} />);
    expect(screen.getByText("38")).toBeTruthy();
    expect(screen.getByText(/likely 36–41/)).toBeTruthy();
    expect(screen.getByText(/weaned about 3 weeks after birth and 80% of piglets born/)).toBeTruthy();
    expect(screen.getByText(/off by 6.3 piglets a week on average, 35% less than "same as last week"/)).toBeTruthy();
  });

  it("asks for more weeks when history is short", () => {
    render(<ForecastBody forecast={{ ...base, status: "not_enough_data", weeks_needed: 18, points: [], scores: [] }} />);
    expect(screen.getByText("18")).toBeTruthy();
    expect(screen.getByText(/more weeks of records/)).toBeTruthy();
  });

  it("flags the plain-average fallback", () => {
    render(<ForecastBody forecast={{ ...base, status: "baseline", model: "moving_average", explanation: { window_weeks: 4 } }} />);
    expect(screen.getByText(/plain 4-week average/)).toBeTruthy();
  });
});

describe("explain", () => {
  it("falls back to the average wording", () => {
    expect(explain({ ...base, model: "moving_average", explanation: { window_weeks: 4 } })).toBe(
      "Based on the average of your last 4 weeks.",
    );
  });
});
