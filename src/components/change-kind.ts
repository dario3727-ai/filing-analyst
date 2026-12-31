/**
 * The word and colors for each kind of risk change, used by the count buttons
 * (change-groups.tsx, in the browser) and by each change (risk-changes.tsx, on
 * the server). In a file of its own because the server can't read values from
 * a "use client" file.
 */
import type { RiskItem } from "@/lib/web/risk-view";

export type ChangeKind = RiskItem["kind"];

export const KIND_STYLE: Record<ChangeKind, { label: string; text: string; tint: string; outline: string }> = {
  added: { label: "New", text: "text-green-800", tint: "bg-green-50", outline: "border-green-600" },
  removed: { label: "Removed", text: "text-red-800", tint: "bg-red-50", outline: "border-red-600" },
  modified: { label: "Reworded", text: "text-blue-800", tint: "bg-blue-50", outline: "border-blue-600" },
};
