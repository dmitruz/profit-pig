"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { WeekRecord } from "@/lib/types";
import { toFormValues, toWeekBody, WEEK_GROUPS, type WeekFormValues } from "@/lib/weekly-fields";
import { addDays, isoWeekOf, isoWeekStart, todayIso, weeksInIsoYear } from "@/lib/weeks";
import { useFarm } from "./farm-context";
import { Button, Card, ErrorText, Notice, Spinner } from "./ui";
import { YearPicker } from "./year-picker";

export const weeksKey = (farmId: string, year: number) => ["weeks", farmId, year];

export function WeeklyPage() {
  const { farm, year } = useFarm();
  const today = isoWeekOf(todayIso());
  const lastWeek = weeksInIsoYear(year);
  const maxWeek = year === today.year ? today.week : year > today.year ? 0 : lastWeek;
  const [selected, setSelected] = useState<{ year: number; week: number }>({
    year,
    week: Math.max(1, year === today.year ? today.week : lastWeek),
  });
  const week = selected.year === year ? selected.week : Math.max(1, maxWeek);

  const weeks = useQuery({
    queryKey: weeksKey(farm.id, year),
    queryFn: () => api.get<WeekRecord[]>(`farms/${farm.id}/production/weekly?year=${year}`),
  });
  const byWeek = new Map(weeks.data?.map((w) => [w.isoWeek, w]));
  const missing = maxWeek - (weeks.data?.filter((w) => w.isoWeek <= maxWeek).length ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Weekly records</h1>
          <p className="text-stone-600">Once a week, write down what happened in the herd. It takes about two minutes.</p>
        </div>
        <YearPicker />
      </div>

      <Card title="Pick a week">
        {weeks.isPending ? (
          <Spinner />
        ) : (
          <>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1.5">
              {Array.from({ length: lastWeek }, (_, i) => i + 1).map((w) => {
                const filled = byWeek.has(w);
                const future = w > maxWeek;
                return (
                  <button
                    key={w}
                    disabled={future}
                    onClick={() => setSelected({ year, week: w })}
                    aria-label={`Week ${w}${filled ? ", entered" : ""}`}
                    aria-pressed={w === week}
                    className={`rounded-md py-1.5 text-sm ${
                      filled ? "bg-emerald-600 text-white" : future ? "bg-stone-50 text-stone-300" : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    } ${w === week ? "ring-2 ring-emerald-900 ring-offset-1" : ""}`}
                  >
                    {w}
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-sm text-stone-600">
              <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-emerald-600 align-middle" /> entered ·{" "}
              {missing > 0 ? `${missing} past week${missing === 1 ? "" : "s"} still empty` : "all past weeks entered"}
            </p>
          </>
        )}
      </Card>

      {!weeks.isPending && maxWeek > 0 && (
        <WeekForm key={`${year}-${week}`} year={year} week={week} record={byWeek.get(week)} />
      )}
      {maxWeek === 0 && <Notice>This year has not started yet.</Notice>}
    </div>
  );
}

function WeekForm({ year, week, record }: { year: number; week: number; record?: WeekRecord }) {
  const { farm } = useFarm();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<WeekFormValues>(() => toFormValues(record));
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const start = isoWeekStart(year, week);
  const path = `farms/${farm.id}/production/weekly/${year}/${week}`;

  const onDone = (message: string) => {
    setDone(message);
    void queryClient.invalidateQueries({ queryKey: weeksKey(farm.id, year) });
    void queryClient.invalidateQueries({ queryKey: ["insights", farm.id] });
  };
  const save = useMutation({
    mutationFn: (body: unknown) => api.put<WeekRecord>(path, body),
    onSuccess: () => onDone("Saved. Your overview is updated."),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(path),
    onSuccess: () => {
      setValues(toFormValues(null));
      onDone(`Week ${week} deleted.`);
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setDone(null);
    const result = toWeekBody(values);
    if ("error" in result) return setFormError(result.error);
    setFormError(null);
    save.mutate(result.body);
  }

  return (
    <Card
      title={
        <>
          Week {week}{" "}
          <span className="text-base font-normal text-stone-500">
            · {formatDate(start)} – {formatDate(addDays(start, 6))}
          </span>
        </>
      }
      actions={record ? <span className="text-sm text-emerald-700">Entered</span> : <span className="text-sm text-stone-500">Not entered yet</span>}
    >
      <form onSubmit={onSubmit} className="space-y-6">
        <p className="text-sm text-stone-600">Leave a box empty if nothing happened. Empty counts as 0.</p>
        {WEEK_GROUPS.map((group) => (
          <fieldset key={group.title}>
            <legend className="mb-1 font-semibold text-stone-900">{group.title}</legend>
            {group.description && <p className="mb-2 text-sm text-stone-500">{group.description}</p>}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.fields.map((f) => (
                <div key={f.key}>
                  <label htmlFor={f.key} className="block text-sm font-medium text-stone-800">
                    {f.label}
                  </label>
                  <p className="mb-1 text-xs text-stone-500">{f.hint}</p>
                  <input
                    id={f.key}
                    inputMode="numeric"
                    value={values[f.key]}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                    placeholder={f.optional ? "not counted" : "0"}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        <ErrorText error={formError ?? save.error ?? remove.error} />
        {done && <Notice tone="success">{done}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Saving…" : `Save week ${week}`}
          </Button>
          {record && (
            <Button
              type="button"
              variant="danger"
              disabled={remove.isPending}
              onClick={() => confirm(`Delete all numbers for week ${week}?`) && remove.mutate()}
            >
              Delete this week
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
