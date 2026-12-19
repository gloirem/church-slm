"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Persistent slim banner shown while the device is offline. */
export function OfflineBanner({ label }: { label: string }) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;

  return (
    <p role="status" className="flex items-center gap-2 bg-neutral-100 px-4 py-2 text-body-sm font-medium text-neutral-600">
      <Icon name="offline" className="size-4" />
      {label}
    </p>
  );
}
