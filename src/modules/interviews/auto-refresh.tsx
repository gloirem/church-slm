"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reads the page again regularly while it is on screen, so that arrivals show by themselves. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const read = () => {
      // Not while someone is typing.
      if (document.visibilityState === "visible" && !document.activeElement?.matches("input, textarea, select")) router.refresh();
    };
    const timer = window.setInterval(read, seconds * 1000);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [router, seconds]);
  return null;
}
