"use client";

import { createContext, useContext } from "react";
import type { Farm } from "@/lib/types";

export type FarmState = {
  farm: Farm;
  year: number;
  setYear: (year: number) => void;
};

export const FarmContext = createContext<FarmState | null>(null);

/** The farmer's single farm and the year they are looking at. */
export function useFarm(): FarmState {
  const state = useContext(FarmContext);
  if (!state) throw new Error("useFarm must be used inside AppShell");
  return state;
}
