import type { Locale } from "@/i18n/config";
import { formatClockTime, formatWeekday } from "@/lib/format";
import type { ServiceTime } from "@/lib/tenant/types";
import { NotPublished } from "./public-page";

export function ServiceTimes({
  times,
  locale,
  emptyLabel,
}: {
  times: ServiceTime[];
  locale: Locale;
  emptyLabel: string;
}) {
  if (times.length === 0) return <NotPublished>{emptyLabel}</NotPublished>;

  return (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {times.map((service) => (
        <li key={service.id} className="flex items-baseline justify-between gap-4 py-3">
          <span className="text-body font-medium first-letter:uppercase">
            {formatWeekday(service.weekday, locale)}
            {service.branch && <span className="font-normal text-neutral-600"> · {service.branch}</span>}
          </span>
          <span className="text-body font-semibold tabular-nums">{formatClockTime(service.time, locale)}</span>
        </li>
      ))}
    </ul>
  );
}
