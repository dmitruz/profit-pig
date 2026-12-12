const nf = (digits: number) =>
  new Intl.NumberFormat("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: digits });

export function formatNumber(value: string | number | null, digits = 1): string {
  if (value === null || value === "") return "—";
  return nf(digits).format(Number(value));
}

export function formatMoney(value: string | number | null, currency: string): string {
  if (value === null || value === "") return "—";
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    maximumFractionDigits: Math.abs(Number(value)) >= 1000 ? 0 : 2,
  }).format(Number(value));
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}
