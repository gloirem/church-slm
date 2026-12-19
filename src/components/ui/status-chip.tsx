import type { ReactNode } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./icon";

export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "brand";

const TONES: Record<Tone, string> = {
  neutral: "bg-neutral-100 text-neutral-600",
  success: "bg-success-soft text-success-ink",
  warning: "bg-warning-soft text-warning-ink",
  danger: "bg-danger-soft text-danger-ink",
  info: "bg-info-soft text-info-ink",
  brand: "bg-brand-soft text-brand",
};

/** Small label. Status is never colour alone: pass an icon with the word. */
export function Badge({ tone = "neutral", icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm px-2 py-1 text-caption font-medium whitespace-nowrap",
        TONES[tone],
      )}
    >
      {icon && <Icon name={icon} className="size-3.5" />}
      {children}
    </span>
  );
}

export type SyncStatus = "pending" | "saved" | "failed";

const SYNC: Record<SyncStatus, { tone: Tone; icon: IconName }> = {
  pending: { tone: "warning", icon: "clock" },
  saved: { tone: "success", icon: "check" },
  failed: { tone: "danger", icon: "alert" },
};

/**
 * Sync state of a write. "saved" must only be shown after the server has
 * confirmed; until then the state is "pending".
 */
export function SyncChip({ status, label }: { status: SyncStatus; label: string }) {
  return (
    <Badge tone={SYNC[status].tone} icon={SYNC[status].icon}>
      {label}
    </Badge>
  );
}
