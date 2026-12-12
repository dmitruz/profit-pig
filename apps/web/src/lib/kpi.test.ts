import { describe, expect, it } from "vitest";
import { expenseShares, kpiStatus } from "./kpi";
import type { Kpi } from "./types";

const range = (value: string | null, low = "10", high = "14") => ({ value, benchmark_range: [low, high] as [string, string] });

describe("kpiStatus", () => {
  it("is good inside the range", () => {
    expect(kpiStatus(range("12"), "higher")).toBe("good");
    expect(kpiStatus(range("12"), "lower")).toBe("good");
  });

  it("treats the better side of the range as good", () => {
    expect(kpiStatus(range("16"), "higher")).toBe("good");
    expect(kpiStatus(range("8"), "lower")).toBe("good"); // low mortality is good
  });

  it("is 'watch' just past the bound and 'bad' further out", () => {
    expect(kpiStatus(range("9.5"), "higher")).toBe("watch");
    expect(kpiStatus(range("5"), "higher")).toBe("bad");
    expect(kpiStatus(range("15"), "lower")).toBe("watch");
    expect(kpiStatus(range("20"), "lower")).toBe("bad");
  });

  it("handles missing values and ranges", () => {
    expect(kpiStatus(range(null), "higher")).toBe("unknown");
    expect(kpiStatus({ value: "3", benchmark_range: null }, "higher")).toBe("no-range");
  });
});

describe("expenseShares", () => {
  it("extracts category shares, largest first", () => {
    const kpi = (code: string, value: string | null) => ({ code, value }) as Kpi;
    expect(
      expenseShares([kpi("expense_share_pct.labour", "30"), kpi("psy", "27"), kpi("expense_share_pct.feed", "70"), kpi("expense_share_pct.x", null)]),
    ).toEqual([
      { code: "feed", share: 70 },
      { code: "labour", share: 30 },
    ]);
  });
});
