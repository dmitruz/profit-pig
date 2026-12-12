"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import type { Sale, SaleCategory } from "@/lib/types";
import { todayIso, yearPeriod } from "@/lib/weeks";
import { useFarm } from "./farm-context";
import { Button, Card, ErrorText, Field, Notice, SelectField, Spinner } from "./ui";
import { YearPicker } from "./year-picker";

const CATEGORY_LABEL: Record<SaleCategory, string> = { piglet: "Piglets", sow: "Cull sows", other: "Other" };

const money = (v: string) => v.trim().replace(",", ".");
const isMoney = (v: string) => /^\d+(\.\d{1,2})?$/.test(v);

/** Total from quantity × price, rounded to cents; empty when either is missing. */
export function saleTotal(quantity: string, price: string): string {
  const q = Number(quantity);
  const p = Number(money(price));
  if (!quantity || !price || !Number.isFinite(q) || !Number.isFinite(p)) return "";
  return (Math.round(q * p * 100) / 100).toFixed(2);
}

export function SalesPage() {
  const { farm, year } = useFarm();
  const queryClient = useQueryClient();
  const period = yearPeriod(year);
  const listKey = ["sales", farm.id, year];
  const [form, setForm] = useState({ category: "piglet" as SaleCategory, date: todayIso(), quantity: "", price: "", total: "" });
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const sales = useQuery({
    queryKey: listKey,
    queryFn: () => api.get<Sale[]>(`farms/${farm.id}/sales?from=${period.from}&to=${period.to}`),
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: listKey });
    void queryClient.invalidateQueries({ queryKey: ["insights", farm.id] });
  };
  const create = useMutation({
    mutationFn: (body: unknown) => api.post<Sale>(`farms/${farm.id}/sales`, body),
    onSuccess: (s) => {
      setDone(`Added: ${s.quantity} × ${CATEGORY_LABEL[s.category].toLowerCase()} for ${formatMoney(s.totalAmount, s.currency)}.`);
      setForm((f) => ({ ...f, quantity: "", price: "", total: "" }));
      refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`farms/${farm.id}/sales/${id}`), onSuccess: refresh });

  const autoTotal = saleTotal(form.quantity, form.price);
  const total = form.total ? money(form.total) : autoTotal;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setDone(null);
    const price = money(form.price);
    if (!/^\d+$/.test(form.quantity)) return setFormError("Number of head must be a whole number.");
    if (price && !isMoney(price)) return setFormError("Price per head must be a number with up to 2 decimals.");
    if (!isMoney(total)) return setFormError("Enter the price per head or the total amount you received.");
    setFormError(null);
    create.mutate({
      category: form.category,
      saleDate: form.date,
      quantity: Number(form.quantity),
      pricePerHead: price || null,
      totalAmount: total,
    });
  }

  const sum = (sales.data ?? []).reduce((s, x) => s + Number(x.totalAmount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Sales</h1>
          <p className="text-stone-600">Add every batch of animals you sell, from the buyer&apos;s settlement.</p>
        </div>
        <YearPicker />
      </div>

      <Card title="Add a sale">
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <SelectField
            id="category"
            label="What did you sell?"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value as SaleCategory })}
          >
            <option value="piglet">Piglets</option>
            <option value="sow">Cull sows</option>
            <option value="other">Other</option>
          </SelectField>
          <Field id="date" label="Date of sale" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <Field
            id="quantity"
            label="Number of head"
            required
            inputMode="numeric"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          />
          <Field
            id="price"
            label={`Price per head (${farm.currency})`}
            inputMode="decimal"
            hint="Optional if you enter the total."
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
          />
          <Field
            id="total"
            label={`Total received (${farm.currency})`}
            inputMode="decimal"
            hint={autoTotal ? `Calculated: ${formatMoney(autoTotal, farm.currency)}. Change it if the settlement differs.` : "Without VAT."}
            placeholder={autoTotal}
            value={form.total}
            onChange={(e) => setForm({ ...form, total: e.target.value })}
          />
          <div className="space-y-3 sm:col-span-2">
            <ErrorText error={formError ?? create.error} />
            {done && <Notice tone="success">{done}</Notice>}
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Saving…" : "Add sale"}
            </Button>
          </div>
        </form>
      </Card>

      <Card title={`Sales in ${year}`} actions={sales.data?.length ? <span className="font-semibold">{formatMoney(sum, farm.currency)}</span> : null}>
        {sales.isPending && <Spinner />}
        <ErrorText error={sales.error ?? remove.error} />
        {sales.data?.length === 0 && <p className="text-stone-500">No sales for {year} yet.</p>}
        {!!sales.data?.length && (
          <table className="w-full text-sm">
            <thead className="text-left text-stone-500">
              <tr>
                <th className="py-1 font-medium">Date</th>
                <th className="font-medium">What</th>
                <th className="text-right font-medium">Head</th>
                <th className="text-right font-medium">Per head</th>
                <th className="text-right font-medium">Total</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {sales.data.map((s) => (
                <tr key={s.id}>
                  <td className="py-1.5">{formatDate(s.saleDate ?? s.periodStart ?? "")}</td>
                  <td>{CATEGORY_LABEL[s.category]}</td>
                  <td className="text-right tabular-nums">{s.quantity}</td>
                  <td className="text-right tabular-nums">{s.pricePerHead ? formatMoney(s.pricePerHead, s.currency) : "—"}</td>
                  <td className="text-right tabular-nums">{formatMoney(s.totalAmount, s.currency)}</td>
                  <td className="pl-2 text-right">
                    <button
                      onClick={() => confirm("Delete this sale?") && remove.mutate(s.id)}
                      className="text-stone-400 hover:text-red-700"
                      aria-label={`Delete sale of ${s.quantity}`}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
