/** Response shapes of the PROFIT Pig API (apps/api). Decimals travel as strings. */

export type User = { id: string; email: string; name: string };

export type Farm = {
  id: string;
  name: string;
  countryCode: string | null;
  currency: string;
  sowCapacity: number | null;
  boarCount: number | null;
  farmType: "sow_to_weaner";
  createdAt: string;
};

export type WeekCounts = {
  farrowings: number;
  inseminations: number;
  pregnantSows: number | null;
  sowInventory: number | null;
  deadSows: number;
  culledSowsSold: number;
  pigletsBorn: number;
  deadPiglets0To8: number;
  pigletsWeaned: number;
  deadWeaners9To35: number;
  pigletsSold: number;
  openingWeanerInventory: number | null;
  closingWeanerInventory: number | null;
};

export type WeekRecord = WeekCounts & {
  id: string;
  isoYear: number;
  isoWeek: number;
  weekStart: string;
};

export type ExpenseCategory = { code: string; name: string; costType: string };

export type Expense = {
  id: string;
  categoryCode: string;
  categoryName: string;
  periodStart: string;
  periodEnd: string | null;
  amount: string;
  currency: string;
  description: string | null;
};

export type SaleCategory = "piglet" | "sow" | "other";

export type Sale = {
  id: string;
  category: SaleCategory;
  saleDate: string | null;
  periodStart: string | null;
  quantity: number;
  pricePerHead: string | null;
  totalAmount: string;
  currency: string;
};

export type DataQuality = "ok" | "provisional" | "missing_input" | string;

export type Kpi = {
  code: string;
  label: string;
  value: string | null;
  unit: string;
  formula: string;
  data_quality_status: DataQuality;
  benchmark_range: [string, string] | null;
  notes: string[];
};

export type Issue = { code: string; severity: string; message: string };

export type Recommendation = {
  code: string;
  category: "production" | "financial" | "data_quality" | string;
  priority: "high" | "medium" | "low";
  title: string;
  message: string;
  action: string;
  kpi_code: string | null;
  benchmark_status: string | null;
};

export type Insights = {
  period: { from: string; to: string };
  recommendations: Recommendation[];
  kpis: Kpi[];
  issues: Issue[];
};

export type ForecastTarget = "piglets_weaned" | "piglets_sold" | "piglets_born" | "farrowings";

export type ForecastPoint = { week_start: string; iso_year: number; iso_week: number; p10: number; p50: number; p90: number };

export type ForecastScore = {
  model: string;
  label: string;
  mase: number | null;
  mae: number | null;
  wape: number | null;
  bias: number | null;
  mae_by_h: (number | null)[];
  coverage: number | null;
};

export type Forecast = {
  formulaVersion: string;
  target: ForecastTarget;
  horizon: number;
  status: "ok" | "baseline" | "not_enough_data";
  weeks_of_history: number;
  weeks_needed: number;
  model: string | null;
  model_label: string | null;
  points: ForecastPoint[];
  scores: ForecastScore[];
  explanation: { lag_weeks?: number; ratio?: number; source?: string; window_weeks?: number; [key: string]: unknown };
  history: { week_start: string; value: number | null }[];
};
