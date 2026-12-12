"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api, auth } from "@/lib/api";
import type { Farm } from "@/lib/types";
import { isoWeekOf, todayIso } from "@/lib/weeks";
import { CreateFarm } from "./create-farm";
import { FarmContext } from "./farm-context";
import { ErrorText, Spinner } from "./ui";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/weekly", label: "Weekly records" },
  { href: "/expenses", label: "Expenses" },
  { href: "/sales", label: "Sales" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [year, setYear] = useState(() => isoWeekOf(todayIso()).year);
  const farms = useQuery({ queryKey: ["farms"], queryFn: () => api.get<Farm[]>("farms") });

  async function logout() {
    await auth.logout();
    queryClient.clear();
    router.replace("/login");
  }

  // One farmer, one farm: the first farm is the farm.
  const farm = farms.data?.[0];

  return (
    <div className="min-h-screen">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="font-bold text-emerald-800">
            PROFIT Pig
          </Link>
          {farm && (
            <nav className="flex flex-wrap gap-1 text-sm">
              {NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-3 py-1.5 ${
                    pathname === item.href ? "bg-emerald-50 font-medium text-emerald-800" : "text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-3 text-sm text-stone-600">
            {farm && <span className="hidden sm:inline">{farm.name}</span>}
            <button onClick={logout} className="hover:text-stone-900">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        {farms.isPending && <Spinner />}
        {farms.error && <ErrorText error={farms.error} />}
        {farms.data && !farm && <CreateFarm />}
        {farm && <FarmContext value={{ farm, year, setYear }}>{children}</FarmContext>}
      </main>
    </div>
  );
}
