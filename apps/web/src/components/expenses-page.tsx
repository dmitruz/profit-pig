"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Expense, ExpenseCategory } from "@/lib/types";
import { monthRange, todayIso, yearPeriod } from "@/lib/weeks";
import { useFarm } from "./farm-context";
import { Button, Card, ErrorText, Field, Notice, SelectField, Spinner } from "./ui";
import { YearPicker } from "./year-picker";

/** Categories a farmer picks most, first; the API's technical "unclassified" last. */
const CATEGORY_ORDER = ["feed", "labour", "electricity", "veterinary", "medicine", "vaccination", "insemination", "bedding", "machinery", "utilisation", "other"];

const monthLabel = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

export function ExpensesPage() {
  const { farm, year } = useFarm();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [done, setDone] = useState<string | null>(null);
  const period = yearPeriod(year);
  const listKey = ["expenses", farm.id, year];

  const categories = useQuery({
    queryKey: ["expense-categories"],
    queryFn: () => api.get<ExpenseCategory[]>("expense-categories"),
    staleTime: Infinity,
  });
  const expenses = useQuery({
    queryKey: listKey,
    queryFn: () => api.get<Expense[]>(`farms/${farm.id}/expenses?from=${period.from}&to=${period.to}`),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: listKey });
    void queryClient.invalidateQueries({ queryKey: ["insights", farm.id] });
  };
  const create = useMutation({
    mutationFn: (body: unknown) => api.post<Expense>(`farms/${farm.id}/expenses`, body),
    onSuccess: (e) => {
      setDone(`Added ${e.categoryName.toLowerCase()} ${formatMoney(e.amount, e.currency)}.`);
      formRef.current?.reset();
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`farms/${farm.id}/expenses/${id}`),
    onSuccess: refresh,
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDone(null);
    const form = new FormData(event.currentTarget);
    const { start, end } = monthRange(String(form.get("month")));
    create.mutate({
      categoryCode: form.get("category"),
      periodStart: start,
      periodEnd: end,
      amount: String(form.get("amount")).replace(",", "."),
      description: String(form.get("description") || "") || null,
    });
  }

  const sortedCategories = (categories.data ?? [])
    .filter((c) => c.code !== "unclassified")
    .sort((a, b) => CATEGORY_ORDER.indexOf(a.code) - CATEGORY_ORDER.indexOf(b.code));

  const byMonth = new Map<string, Expense[]>();
  for (const e of expenses.data ?? []) {
    const key = e.periodStart.slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), e]);
  }
  const months = [...byMonth.keys()].sort().reverse();
  const total = (expenses.data ?? []).reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Expenses</h1>
          <p className="text-stone-600">Add your costs once a month, from invoices or your bank statement.</p>
        </div>
        <YearPicker />
      </div>

      <Card title="Add a cost">
        <form ref={formRef} onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <SelectField id="category" label="What was it for?" required defaultValue="feed">
            {sortedCategories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </SelectField>
          <Field id="month" label="Month" type="month" required defaultValue={todayIso().slice(0, 7)} />
          <Field
            id="amount"
            label={`Amount (${farm.currency})`}
            required
            inputMode="decimal"
            pattern="-?\d+([.,]\d{1,2})?"
            title="A number with up to 2 decimals"
            hint="Without VAT, as on the invoice. Use a minus for a refund."
          />
          <Field id="description" label="Note (optional)" maxLength={255} hint="e.g. supplier or invoice number" />
          <div className="space-y-3 sm:col-span-2">
            <ErrorText error={create.error} />
            {done && <Notice tone="success">{done}</Notice>}
            <Button type="submit" disabled={create.isPending || categories.isPending}>
              {create.isPending ? "Saving…" : "Add cost"}
            </Button>
          </div>
        </form>
      </Card>

      <Card
        title={`Costs in ${year}`}
        actions={expenses.data?.length ? <span className="font-semibold">{formatMoney(total, farm.currency)}</span> : null}
      >
        {expenses.isPending && <Spinner />}
        <ErrorText error={expenses.error ?? remove.error} />
        {expenses.data?.length === 0 && <p className="text-stone-500">No costs for {year} yet.</p>}
        <div className="space-y-5">
          {months.map((m) => {
            const rows = byMonth.get(m)!;
            const monthTotal = rows.reduce((s, e) => s + Number(e.amount), 0);
            return (
              <div key={m}>
                <div className="mb-1 flex justify-between border-b border-stone-200 pb-1 text-sm font-semibold">
                  <span>{monthLabel(`${m}-01`)}</span>
                  <span>{formatMoney(monthTotal, farm.currency)}</span>
                </div>
                <ul className="divide-y divide-stone-100">
                  {rows.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 py-1.5 text-sm">
                      <span className="w-32 shrink-0">{e.categoryName}</span>
                      <span className="flex-1 truncate text-stone-500">{e.description}</span>
                      <span className="tabular-nums">{formatMoney(e.amount, e.currency)}</span>
                      <button
                        onClick={() => confirm("Delete this cost?") && remove.mutate(e.id)}
                        className="text-stone-400 hover:text-red-700"
                        aria-label={`Delete ${e.categoryName} ${e.amount}`}
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
