"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Aggiorna i dati server-rendered a intervalli regolari (dashboard in tempo reale). */
export function AutoRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const interval = setInterval(() => router.refresh(), Math.max(seconds, 5) * 1000);
    return () => clearInterval(interval);
  }, [router, seconds]);
  return null;
}
