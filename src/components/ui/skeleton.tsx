import { cn } from "./cn";

/** Placeholder in the shape of the content it stands for. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-neutral-100", className)} />;
}
