"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { expenseShares, findKpi, PRODUCTION_KPIS } from "@/lib/kpi";
import type { Expense, ExpenseCategory, Insights, Kpi, Recommendation, Sale, WeekRecord } from "@/lib/types";
import { isoWeekOf, todayIso, yearPeriod } from "@/lib/weeks";
import { useFarm } from "./farm-context";
import { ForecastCard } from "./forecast-card";
import { KpiCard } from "./kpi-card";
import { Card, ErrorText, Notice, Spinner } from "./ui";
import { weeksKey } from "./weekly-page";
import { YearPicker } from "./year-picker";

export function Dashboard() {
  const { farm, year } = useFarm();
  const period = yearPeriod(year);
  const range = `from=${period.from}&to=${period.to}`;

  const weeks = useQuery({
    queryKey: weeksKey(farm.id, year),
    queryFn: () => api.get<WeekRecord[]>(`farms/${farm.id}/production/weekly?year=${year}`),
  });
  const expenses = useQuery({
    queryKey: ["expenses", farm.id, year],
    queryFn: () => api.get<Expense[]>(`farms/${farm.id}/expenses?${range}`),
  });
  const sales = useQuery({
    queryKey: ["sales", farm.id, year],
    queryFn: () => api.get<Sale[]>(`farms/${farm.id}/sales?${range}`),
  });
  const categories = useQuery({
    queryKey: ["expense-categories"],
    queryFn: () => api.get<ExpenseCategory[]>("expense-categories"),
    staleTime: Infinity,
  });

  const counts = {
    weeks: weeks.data?.length ?? 0,
    months: new Set(expenses.data?.map((e) => e.periodStart.slice(0, 7))).size,
    sales: sales.data?.length ?? 0,
  };
  const hasData = counts.weeks + counts.months + counts.sales > 0;
  const listsLoaded = weeks.data && expenses.data && sales.data;

  const insights = useQuery({
    queryKey: ["insights", farm.id, year],
    queryFn: () => api.get<Insights>(`farms/${farm.id}/recommendations?${range}`),
    enabled: !!listsLoaded && hasData,
  });

  const fullYear = counts.weeks >= period.weeks;
  const today = isoWeekOf(todayIso());
  const weeksSoFar = year < today.year ? period.weeks : year === today.year ? today.week : 0;
  const listError = weeks.error ?? expenses.error ?? sales.error;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{farm.name}</h1>
          <p className="text-stone-600">
            Overview for {year} · {formatDate(period.from)} – {formatDate(period.to)}
          </p>
        </div>
        <YearPicker />
      </div>

      <ErrorText error={listError} />
      {!listsLoaded && !listError && <Spinner />}

      {listsLoaded && !hasData && <GettingStarted year={year} />}

      {listsLoaded && hasData && (
        <>
          <DataStatus counts={counts} weeksSoFar={weeksSoFar} totalWeeks={period.weeks} />
          {counts.weeks > 0 && <ForecastCard farmId={farm.id} />}
          {insights.isPending && <Spinner label="Calculating your figures…" />}
          <ErrorText error={insights.error} />
          {insights.data && (
            <>
              <MoneySummary kpis={insights.data.kpis} currency={farm.currency} />
              <Advice
                recommendations={insights.data.recommendations.filter(
                  // Per-sow-per-year figures over part of a year are not comparable with yearly targets.
                  (r) => fullYear || !r.kpi_code || !PRODUCTION_KPIS[r.kpi_code]?.perSowYear,
                )}
              />
              <HerdPerformance kpis={insights.data.kpis} fullYear={fullYear} weeks={counts.weeks} totalWeeks={period.weeks} />
              <ExpenseShares kpis={insights.data.kpis} categories={categories.data ?? []} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function GettingStarted({ year }: { year: number }) {
  const steps = [
    { href: "/weekly", title: "Enter your weekly herd numbers", text: "Litters, piglets born, weaned, sold and losses. One short form per week." },
    { href: "/expenses", title: "Add your monthly costs", text: "Feed, labour, vet, electricity… from your invoices." },
    { href: "/sales", title: "Add your sales", text: "Each batch of piglets or cull sows you sold." },
  ];
  return (
    <Card title={`No numbers for ${year} yet. Start here:`}>
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.href}>
            <Link href={s.href} className="flex gap-4 rounded-lg border border-stone-200 p-4 hover:border-emerald-600 hover:bg-emerald-50/40">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-700 font-bold text-white">{i + 1}</span>
              <span>
                <span className="block font-semibold">{s.title}</span>
                <span className="text-sm text-stone-600">{s.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-stone-600">
        As soon as you enter numbers, this page shows how your herd performs against targets, what you earn per piglet, and what to
        improve first.
      </p>
    </Card>
  );
}

function DataStatus({ counts, weeksSoFar, totalWeeks }: { counts: { weeks: number; months: number; sales: number }; weeksSoFar: number; totalWeeks: number }) {
  const items = [
    { href: "/weekly", label: "Weekly records", value: `${counts.weeks} of ${totalWeeks} weeks`, ok: counts.weeks >= weeksSoFar },
    { href: "/expenses", label: "Costs", value: `${counts.months} of 12 months`, ok: counts.months > 0 },
    { href: "/sales", label: "Sales", value: `${counts.sales} ${counts.sales === 1 ? "entry" : "entries"}`, ok: counts.sales > 0 },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map((i) => (
        <Link key={i.href} href={i.href} className="rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-sm hover:border-emerald-600">
          <span className="block text-xs uppercase tracking-wide text-stone-500">{i.label}</span>
          <span className="font-semibold">{i.value}</span>
          {!i.ok && <span className="ml-2 text-xs text-amber-700">add more →</span>}
        </Link>
      ))}
    </div>
  );
}

function MoneySummary({ kpis, currency }: { kpis: Kpi[]; currency: string }) {
  const v = (code: string) => findKpi(kpis, code)?.value ?? null;
  const surplus = v("operating_surplus");
  const cost = v("allocated_cost_per_piglet_sold");
  const price = v("avg_piglet_price");
  const tiles = [
    { label: "Income from sales", value: formatMoney(v("total_revenue"), currency) },
    { label: "Costs", value: formatMoney(v("total_expenses"), currency) },
    {
      label: "Result (income − costs)",
      value: formatMoney(surplus, currency),
      tone: surplus === null ? "" : Number(surplus) >= 0 ? "text-emerald-700" : "text-red-700",
    },
  ];
  return (
    <Card title="Money">
      <div className="grid gap-4 sm:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label}>
            <p className="text-sm text-stone-500">{t.label}</p>
            <p className={`text-2xl font-bold tabular-nums ${t.tone ?? ""}`}>{t.value}</p>
          </div>
        ))}
      </div>
      {cost !== null && price !== null && (
        <Notice tone={Number(price) >= Number(cost) ? "success" : "warning"}>
          Each piglet sold costs you <strong>{formatMoney(cost, currency)}</strong> (all farm costs ÷ piglets sold) and sells for{" "}
          <strong>{formatMoney(price, currency)}</strong> on average.{" "}
          {Number(price) >= Number(cost)
            ? `You earn about ${formatMoney(Number(price) - Number(cost), currency)} per piglet.`
            : `You lose about ${formatMoney(Number(cost) - Number(price), currency)} per piglet. The price you need to break even is ${formatMoney(cost, currency)}.`}
        </Notice>
      )}
      <p className="mt-3 text-xs text-stone-500">Result counts only the costs and sales you entered. It is not your tax profit.</p>
    </Card>
  );
}

const PRIORITY_STYLE: Record<string, string> = {
  high: "border-l-red-500",
  medium: "border-l-amber-500",
  low: "border-l-stone-300",
};

function Advice({ recommendations }: { recommendations: Recommendation[] }) {
  const advice = recommendations.filter((r) => r.category !== "data_quality");
  const dataChecks = recommendations.filter((r) => r.category === "data_quality");
  return (
    <Card title="What to look at first">
      {advice.length === 0 && <p className="text-stone-600">Nothing stands out. Your figures are within the target ranges.</p>}
      <ul className="space-y-3">
        {advice.map((r) => (
          <li key={r.code} className={`rounded-lg border border-l-4 border-stone-200 bg-stone-50/50 p-3 ${PRIORITY_STYLE[r.priority]}`}>
            <p className="font-semibold">{r.title}</p>
            <p className="text-sm text-stone-600">{r.message}</p>
            <p className="mt-1 text-sm">
              <span className="font-medium">What to do: </span>
              {r.action}
            </p>
          </li>
        ))}
      </ul>
      {dataChecks.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-medium text-stone-700">
            Check your numbers ({dataChecks.length})
          </summary>
          <ul className="mt-2 space-y-2 text-sm text-stone-600">
            {dataChecks.map((r) => (
              <li key={r.code}>
                <span className="font-medium text-stone-800">{r.title}.</span> {r.message} {r.action}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

function HerdPerformance({ kpis, fullYear, weeks, totalWeeks }: { kpis: Kpi[]; fullYear: boolean; weeks: number; totalWeeks: number }) {
  const caveat = fullYear
    ? undefined
    : `Counted over ${weeks} of ${totalWeeks} weeks, so this per-year figure is still low. It becomes comparable once the whole year is entered.`;
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Herd performance</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(PRODUCTION_KPIS).map(([code, meta]) => {
          const kpi = findKpi(kpis, code);
          if (!kpi) return null;
          return <KpiCard key={code} kpi={kpi} {...meta} caveat={meta.perSowYear ? caveat : undefined} />;
        })}
      </div>
      <p className="mt-2 text-xs text-stone-500">
        Targets are working ranges for sow-to-weaner farms and are still being verified.
      </p>
    </section>
  );
}

function ExpenseShares({ kpis, categories }: { kpis: Kpi[]; categories: ExpenseCategory[] }) {
  const shares = expenseShares(kpis);
  if (shares.length === 0) return null;
  const name = (code: string) => categories.find((c) => c.code === code)?.name ?? code;
  return (
    <Card title="Where the money goes">
      <ul className="space-y-2">
        {shares.map((s) => (
          <li key={s.code} className="grid grid-cols-[8rem_1fr_3.5rem] items-center gap-3 text-sm">
            <span>{name(s.code)}</span>
            <span className="h-3 rounded-full bg-stone-100">
              <span className="block h-3 rounded-full bg-emerald-600" style={{ width: `${Math.max(0, Math.min(100, s.share))}%` }} />
            </span>
            <span className="text-right tabular-nums">{formatNumber(s.share, 0)}%</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
