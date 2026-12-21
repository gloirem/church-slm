import type { HTMLAttributes } from "react";
import { cn } from "./cn";

/** Border-led surface (elevation 0): a thin border, no shadow. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("ui-card rounded-lg border border-neutral-200 bg-neutral-0", className)} {...props} />;
}
