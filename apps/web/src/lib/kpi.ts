import type { Kpi } from "./types";

type KpiMeta = {
  /** Short name a farmer recognises. */
  title: string;
  /** One sentence: what the number means. */
  explain: string;
  better: "higher" | "lower";
  /** Ratio against average sow inventory over the period: only meaningful for a full year. */
  perSowYear?: boolean;
  /** Decimals to show; ranges like 2.3–2.4 need two. */
  digits?: number;
};

/** Production KPIs shown on the dashboard, in reading order. */
export const PRODUCTION_KPIS: Record<string, KpiMeta> = {
  psy: {
    title: "Piglets sold per sow per year",
    explain: "The main productivity figure: how many piglets each sow gives you to sell in a year.",
    better: "higher",
    perSowYear: true,
  },
  born_per_farrowing: {
    title: "Piglets born per litter",
    explain: "Average litter size at birth.",
    better: "higher",
  },
  weaned_per_farrowing: {
    title: "Piglets weaned per litter",
    explain: "How many piglets per litter survive to weaning.",
    better: "higher",
  },
  pre_weaning_mortality_pct: {
    title: "Piglet losses before weaning",
    explain: "Share of born piglets that died before weaning (0–8 kg).",
    better: "lower",
  },
  weaner_mortality_pct: {
    title: "Weaner losses",
    explain: "Share of weaned piglets that died before sale (9–35 kg).",
    better: "lower",
  },
  farrowings_per_sow_year: {
    title: "Litters per sow per year",
    explain: "How often each sow farrows. Fewer litters means more empty days.",
    better: "higher",
    perSowYear: true,
    digits: 2,
  },
  farrowings_to_inseminations_pct: {
    title: "Farrowings per 100 inseminations",
    explain: "Rough success rate of inseminations over the year.",
    better: "higher",
  },
  sow_mortality_pct: {
    title: "Sow losses",
    explain: "Dead sows per 100 sows in the herd.",
    better: "lower",
    perSowYear: true,
  },
};

/** Up to 10% past the bound on the wrong side is "close", beyond that "needs attention". */
const WATCH_MARGIN = 0.1;

export type KpiStatus = "good" | "watch" | "bad" | "unknown" | "no-range";

/**
 * Compares a KPI value with its reference range, taking into account whether
 * a higher or lower value is better (e.g. mortality below the range is good).
 * Ranges are provisional working targets from the API, not verified benchmarks.
 */
export function kpiStatus(kpi: Pick<Kpi, "value" | "benchmark_range">, better: "higher" | "lower"): KpiStatus {
  if (kpi.value === null) return "unknown";
  if (!kpi.benchmark_range) return "no-range";
  const value = Number(kpi.value);
  const [low, high] = kpi.benchmark_range.map(Number);
  if (value >= low && value <= high) return "good";
  const beyondGoodSide = better === "higher" ? value > high : value < low;
  if (beyondGoodSide) return "good";
  const bound = better === "higher" ? low : high;
  const gap = Math.abs(value - bound) / Math.abs(bound || 1);
  return gap <= WATCH_MARGIN ? "watch" : "bad";
}

export const STATUS_TEXT: Record<KpiStatus, string> = {
  good: "On target",
  watch: "Close to target",
  bad: "Needs attention",
  unknown: "Not enough data",
  "no-range": "",
};

/** Expense share KPIs come as expense_share_pct.<category>. */
export function expenseShares(kpis: Kpi[]): { code: string; share: number }[] {
  return kpis
    .filter((k) => k.code.startsWith("expense_share_pct.") && k.value !== null)
    .map((k) => ({ code: k.code.slice("expense_share_pct.".length), share: Number(k.value) }))
    .sort((a, b) => b.share - a.share);
}

export const findKpi = (kpis: Kpi[], code: string): Kpi | undefined => kpis.find((k) => k.code === code);
