"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { api } from "@/lib/api";
import type { Farm } from "@/lib/types";
import { Button, Card, ErrorText, Field, SelectField } from "./ui";

const COUNTRIES = [
  ["DK", "Denmark", "DKK"],
  ["UA", "Ukraine", "UAH"],
  ["PL", "Poland", "PLN"],
  ["DE", "Germany", "EUR"],
  ["NL", "Netherlands", "EUR"],
  ["ES", "Spain", "EUR"],
  ["LT", "Lithuania", "EUR"],
] as const;

/** First run: the farmer describes their farm once. */
export function CreateFarm() {
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (data: unknown) => api.post<Farm>("farms", data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["farms"] }),
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const country = COUNTRIES.find(([code]) => code === form.get("country"));
    const sows = String(form.get("sows") ?? "");
    create.mutate({
      name: String(form.get("name")),
      countryCode: country?.[0],
      currency: country?.[2] ?? "EUR",
      sowCapacity: sows ? Number(sows) : undefined,
    });
  }

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-2 text-2xl font-bold">Welcome! Tell us about your farm</h1>
      <p className="mb-6 text-stone-600">
        This takes a minute. After that you enter your weekly numbers, costs and sales, and PROFIT Pig shows how your
        herd performs and what to improve.
      </p>
      <Card>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field id="name" label="Farm name" required maxLength={200} placeholder="e.g. Hillside Farm" />
          <SelectField id="country" label="Country" hint="Sets the currency for your costs and sales." defaultValue="DK">
            {COUNTRIES.map(([code, name, currency]) => (
              <option key={code} value={code}>
                {name} ({currency})
              </option>
            ))}
          </SelectField>
          <Field id="sows" label="Number of sows" type="number" min={0} step={1} hint="Roughly, today. You can be exact later in the weekly records." />
          <ErrorText error={create.error} />
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? "Saving…" : "Create my farm"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
