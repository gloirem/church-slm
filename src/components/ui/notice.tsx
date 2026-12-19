import type { ReactNode } from "react";
import { cn } from "./cn";
import { Icon, type IconName } from "./icon";

export type NoticeTone = "info" | "success" | "pending" | "error";

const TONES: Record<NoticeTone, { box: string; icon: IconName }> = {
  info: { box: "border-info/30 bg-info-soft text-info-ink", icon: "info" },
  success: { box: "border-success/30 bg-success-soft text-success-ink", icon: "check" },
  pending: { box: "border-warning/30 bg-warning-soft text-warning-ink", icon: "clock" },
  error: { box: "border-danger/30 bg-danger-soft text-danger-ink", icon: "alert" },
};

/** Inline notice. Errors are announced immediately, other tones politely. */
export function Notice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: NoticeTone;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-md border px-4 py-3 text-body-sm", TONES[tone].box, className)}
    >
      <Icon name={TONES[tone].icon} className="mt-0.5 size-4" />
      <div className="flex flex-col gap-0.5">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}
