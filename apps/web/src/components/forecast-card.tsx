"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { formatDate, formatNumber } from "@/lib/format";
import type { Forecast, ForecastTarget } from "@/lib/types";
import { Card, ErrorText, Notice, Spinner } from "./ui";

const TARGETS: { value: ForecastTarget; label: string; unit: string }[] = [
  { value: "piglets_weaned", label: "Piglets weaned", unit: "piglets" },
  { value: "piglets_sold", label: "Piglets sold", unit: "piglets" },
  { value: "piglets_born", label: "Piglets born", unit: "piglets" },
  { value: "farrowings", label: "Litters", unit: "litters" },
];

const HORIZON = 8;
const HISTORY_WEEKS = 12;

export function ForecastCard({ farmId }: { farmId: string }) {
  const [target, setTarget] = useState<ForecastTarget>("piglets_weaned");
  const forecast = useQuery({
    queryKey: ["forecast", farmId, target, HORIZON],
    queryFn: () => api.get<Forecast>(`farms/${farmId}/forecast?target=${target}&horizon=${HORIZON}`),
  });
  return (
    <Card
      title="Next 8 weeks"
      actions={
        <div role="group" aria-label="What to forecast" className="flex flex-wrap gap-1">
          {TARGETS.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={t.value === target}
              onClick={() => setTarget(t.value)}
              className={`rounded-full px-3 py-1 text-sm ${
                t.value === target ? "bg-emerald-700 text-white" : "border border-stone-300 text-stone-700 hover:bg-stone-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      }
    >
      <ErrorText error={forecast.error} />
      {forecast.isPending && <Spinner label="Calculating the forecast…" />}
      {forecast.data && <ForecastBody forecast={forecast.data} />}
    </Card>
  );
}

export function ForecastBody({ forecast }: { forecast: Forecast }) {
  const meta = TARGETS.find((t) => t.value === forecast.target) ?? TARGETS[0];
  if (forecast.status === "not_enough_data") {
    return (
      <Notice>
        Enter <strong>{forecast.weeks_needed}</strong> more {forecast.weeks_needed === 1 ? "week" : "weeks"} of records to get a
        forecast. It needs about half a year of history to check itself against what really happened.
      </Notice>
    );
  }
  const next = forecast.points[0];
  const chosen = forecast.scores.find((s) => s.model === forecast.model);
  return (
    <div className="space-y-4">
      {next && (
        <p className="text-stone-700">
          Week {next.iso_week} ({formatDate(next.week_start)}): about{" "}
          <strong className="text-xl tabular-nums text-stone-900">{formatNumber(next.p50, 0)}</strong> {meta.unit.toLowerCase()}{" "}
          <span className="text-stone-500">
            (likely {formatNumber(next.p10, 0)}–{formatNumber(next.p90, 0)})
          </span>
        </p>
      )}
      <ForecastChart forecast={forecast} />
      <p className="text-sm text-stone-600">{explain(forecast)}</p>
      {forecast.status === "baseline" && (
        <Notice tone="warning">
          No pattern in your records predicts this better than the recent average yet, so this is a plain 4-week average. Treat it as a
          rough guide.
        </Notice>
      )}
      {chosen?.mae != null && (
        <p className="text-xs text-stone-500">
          Checked on your own past weeks: this method was off by {formatNumber(chosen.mae, 1)} {meta.unit} a week on average
          {chosen.mase != null && chosen.mase < 1 && `, ${formatNumber((1 - chosen.mase) * 100, 0)}% less than "same as last week"`}.
          The shaded band holds the real number about 8 times out of 10.
        </p>
      )}
    </div>
  );
}

export function explain(f: Forecast): string {
  const e = f.explanation;
  if (f.model === "biological" && e.lag_weeks != null && e.ratio != null) {
    const share = formatNumber(e.ratio * 100, 0);
    if (f.target === "piglets_weaned")
      return `Your piglets are weaned about ${e.lag_weeks} weeks after birth and ${share}% of piglets born reach weaning, so the next ${e.lag_weeks} weeks come from litters already born. Later weeks follow the recent trend.`;
    if (f.target === "piglets_sold")
      return `About ${share}% of weaned piglets are sold ${e.lag_weeks} weeks after weaning, so the next ${e.lag_weeks} weeks come from piglets already weaned. Later weeks follow the recent trend.`;
    if (f.target === "farrowings")
      return `${share} litters for every sow inseminated 16 weeks earlier, so the next 16 weeks come from inseminations already made.`;
  }
  if (f.model === "ets") return "Based on your recent weeks, with the latest weeks counting most.";
  return `Based on the average of your last ${e.window_weeks ?? 4} weeks.`;
}

function ForecastChart({ forecast }: { forecast: Forecast }) {
  const hist = forecast.history.slice(-HISTORY_WEEKS);
  const pts = forecast.points;
  const all = [...hist.map((h) => h.value ?? 0), ...pts.map((p) => p.p90), ...pts.map((p) => p.p10)];
  const max = Math.max(1, ...all) * 1.1;
  const W = 640, H = 200, left = 36, right = 8, top = 8, bottom = 24;
  const n = hist.length + pts.length;
  const x = (i: number) => left + (i * (W - left - right)) / Math.max(1, n - 1);
  const y = (v: number) => top + (1 - v / max) * (H - top - bottom);
  const histPath = hist
    .map((h, i) => (h.value === null ? null : `${x(i)},${y(h.value)}`))
    .filter(Boolean)
    .join(" ");
  const off = hist.length;
  const last = hist.at(-1);
  const fcLine = [last?.value != null ? `${x(off - 1)},${y(last.value)}` : null, ...pts.map((p, i) => `${x(off + i)},${y(p.p50)}`)]
    .filter(Boolean)
    .join(" ");
  const band = [...pts.map((p, i) => `${x(off + i)},${y(p.p90)}`), ...pts.map((p, i) => `${x(off + i)},${y(p.p10)}`).reverse()].join(" ");
  const ticks = [0, max / 2, max];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Recorded and forecast ${forecast.target.replace("_", " ")}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} stroke="#e7e5e4" />
          <text x={left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#78716c">
            {formatNumber(t, 0)}
          </text>
        </g>
      ))}
      <line x1={x(off - 0.5)} x2={x(off - 0.5)} y1={top} y2={H - bottom} stroke="#d6d3d1" strokeDasharray="4 4" />
      <text x={x(off - 0.5) + 4} y={top + 10} fontSize="11" fill="#78716c">
        forecast
      </text>
      <polygon points={band} fill="#059669" fillOpacity="0.15" />
      <polyline points={histPath} fill="none" stroke="#57534e" strokeWidth="2" />
      <polyline points={fcLine} fill="none" stroke="#047857" strokeWidth="2" strokeDasharray="5 3" />
      {pts.map((p, i) => (
        <circle key={p.week_start} cx={x(off + i)} cy={y(p.p50)} r="3" fill="#047857" />
      ))}
      {[0, off, n - 1].map((i) => {
        const iso = i < off ? hist[i]?.week_start : pts[i - off]?.week_start;
        return iso ? (
          <text key={i} x={x(i)} y={H - 6} fontSize="11" fill="#78716c" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
            {formatDate(iso).replace(/ \d{4}$/, "")}
          </text>
        ) : null;
      })}
    </svg>
  );
}
