"use client";

import { useEffect, useState } from "react";
import { percentLoaded } from "@/lib/prepare/progress";
import type { Step } from "@/lib/prepare/prepare";

/** A load's percentage, moving a few times a second while it runs. */
export function usePercent(steps: readonly Step[], running: boolean): number {
  // 0 until the first tick: the server and the first render have no clock.
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(timer);
  }, [running]);
  return percentLoaded(steps, now);
}
