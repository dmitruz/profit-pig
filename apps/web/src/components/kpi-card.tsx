import { formatNumber } from "@/lib/format";
import { kpiStatus, STATUS_TEXT, type KpiStatus } from "@/lib/kpi";
import type { Kpi } from "@/lib/types";

const STATUS_STYLE: Record<KpiStatus, string> = {
  good: "bg-emerald-100 text-emerald-800",
  watch: "bg-amber-100 text-amber-800",
  bad: "bg-red-100 text-red-800",
  unknown: "bg-stone-100 text-stone-600",
  "no-range": "",
};

type Props = {
  kpi: Kpi;
  title: string;
  explain: string;
  better: "higher" | "lower";
  digits?: number;
  /** Shown when the value cannot be trusted yet, e.g. a per-year figure over part of a year. */
  caveat?: string;
};

export function KpiCard({ kpi, title, explain, better, digits = 1, caveat }: Props) {
  const status = caveat ? "unknown" : kpiStatus(kpi, better);
  const unit = kpi.unit === "%" ? "%" : ` ${kpi.unit}`;
  return (
    <article className="flex flex-col rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-stone-700">{title}</h3>
        {STATUS_TEXT[status] && (
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>
            {caveat ? "Wait for full year" : STATUS_TEXT[status]}
          </span>
        )}
      </div>
      <p className="mt-2 text-3xl font-bold tabular-nums text-stone-900">
        {kpi.value === null ? "—" : formatNumber(kpi.value, digits)}
        {kpi.value !== null && <span className="text-base font-normal text-stone-500">{unit}</span>}
      </p>
      {kpi.benchmark_range && (
        <p className="text-xs text-stone-500">
          Target {kpi.benchmark_range[0]}–{kpi.benchmark_range[1]}
          {kpi.unit === "%" ? "%" : ""} · {better === "lower" ? "lower is better" : "higher is better"}
        </p>
      )}
      <p className="mt-2 text-sm text-stone-600">{explain}</p>
      {caveat && <p className="mt-2 text-xs text-amber-800">{caveat}</p>}
      {kpi.value === null && <p className="mt-2 text-xs text-stone-500">Not enough records yet to calculate this.</p>}
    </article>
  );
}
