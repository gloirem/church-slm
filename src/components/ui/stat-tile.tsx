import { Skeleton } from "./skeleton";

/**
 * A number with its label and plain-language context.
 * `null` means "no data" and renders an em dash, never 0.
 */
export function StatTile({
  label,
  value,
  context,
  noDataLabel,
  loading = false,
}: {
  label: string;
  value: string | null;
  /** For example the "as of" time of the figure. */
  context?: string;
  /** Screen-reader text for the em dash. */
  noDataLabel: string;
  loading?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-body-sm text-neutral-600">{label}</dt>
      <dd className="text-h1 font-semibold text-neutral-900 tabular-nums">
        {loading ? (
          <Skeleton className="h-9 w-16" />
        ) : value === null ? (
          <>
            <span aria-hidden="true" className="font-normal text-neutral-500">
              —
            </span>
            <span className="sr-only">{noDataLabel}</span>
          </>
        ) : (
          value
        )}
      </dd>
      {context && <dd className="text-caption font-medium text-neutral-600">{context}</dd>}
    </div>
  );
}
