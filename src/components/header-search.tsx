"use client";

/**
 * The search box on a company's page. Put away while another company loads
 * (decisions 2026-12-28), when the strip at the top (load-bar.tsx) is what
 * matters; back as soon as that load ends. Its height stays, so the page
 * below doesn't jump.
 */
import { useSyncExternalStore } from "react";
import { currentLoads, isLoadingElsewhere, noLoads, subscribeToLoads } from "@/lib/prepare/jobs";
import { SearchForm } from "./search-form";

export function HeaderSearch({ company }: { company: { ticker: string; name: string } }) {
  const loads = useSyncExternalStore(subscribeToLoads, currentLoads, noLoads);
  if (isLoadingElsewhere(loads, company.ticker)) return <div className="h-12" />;
  return <SearchForm initial={company} />;
}
