"use client";

import { useEffect, useState } from "react";
import { percentLoaded, timeLeft } from "@/lib/prepare/progress";
import type { Step } from "@/lib/prepare/prepare";

/** A load's percentage and time left, moving a few times a second while it runs. */
export function useProgress(steps: readonly Step[], running: boolean): { percent: number; left: string } {
  // 0 until the first tick: the server and the first render have no clock.
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 300);
    return () => clearInterval(timer);
  }, [running]);
  return { percent: percentLoaded(steps, now), left: timeLeft(steps, now) };
}
