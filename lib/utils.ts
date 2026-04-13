/**
 * lib/utils.ts
 * Utilidades compartidas de UI y datos.
 */

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { BrightonLevel } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const LEVEL_COLORS: Record<BrightonLevel, string> = {
  1: "bg-emerald-500/20 border-emerald-500 text-emerald-300",
  2: "bg-blue-500/20 border-blue-500 text-blue-300",
  3: "bg-amber-500/20 border-amber-500 text-amber-300",
  4: "bg-purple-500/20 border-purple-500 text-purple-300",
  5: "bg-red-500/20 border-red-500 text-red-300",
};

export const LEVEL_BADGE_COLORS: Record<BrightonLevel, string> = {
  1: "bg-emerald-500 text-white",
  2: "bg-blue-500 text-white",
  3: "bg-amber-500 text-black",
  4: "bg-purple-500 text-white",
  5: "bg-red-500 text-white",
};

export const LEVEL_ICONS: Record<BrightonLevel, string> = {
  1: "✓",
  2: "◎",
  3: "△",
  4: "?",
  5: "✗",
};

export function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function downloadJSON(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
