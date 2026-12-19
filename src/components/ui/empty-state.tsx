import type { ReactNode } from "react";
import { cn } from "./cn";

/** One sentence on what belongs here, plus at most one action. */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-2 rounded-md border border-dashed border-neutral-400 bg-neutral-50 px-4 py-5",
        className,
      )}
    >
      <p className="text-body font-semibold text-neutral-900">{title}</p>
      {description && <p className="text-body-sm text-neutral-600">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
