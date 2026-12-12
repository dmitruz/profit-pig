import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Kpi } from "@/lib/types";
import { KpiCard } from "./kpi-card";

const kpi = (value: string | null): Kpi => ({
  code: "pre_weaning_mortality_pct",
  label: "Pre-weaning mortality",
  value,
  unit: "%",
  formula: "",
  data_quality_status: "ok",
  benchmark_range: ["10", "14"],
  notes: [],
});

describe("KpiCard", () => {
  it("shows the value, target and status", () => {
    render(<KpiCard kpi={kpi("13.33")} title="Piglet losses" explain="Share that died." better="lower" />);
    expect(screen.getByText("13.3")).toBeTruthy();
    expect(screen.getByText(/Target 10–14% · lower is better/)).toBeTruthy();
    expect(screen.getByText("On target")).toBeTruthy();
  });

  it("flags a bad value", () => {
    render(<KpiCard kpi={kpi("20")} title="Piglet losses" explain="" better="lower" />);
    expect(screen.getByText("Needs attention")).toBeTruthy();
  });

  it("asks to wait when the figure is not comparable yet", () => {
    render(<KpiCard kpi={kpi("1")} title="PSY" explain="" better="higher" caveat="Only 4 of 52 weeks." />);
    expect(screen.getByText("Wait for full year")).toBeTruthy();
    expect(screen.getByText("Only 4 of 52 weeks.")).toBeTruthy();
  });
});
