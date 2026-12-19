import type { Locale } from "@/i18n/config";
import { formatClockTime, formatWeekday } from "@/lib/format";
import { NotPublished } from "./public-page";
import type { ServiceSlot } from "./types";

/** "07 h 30 – 09 h 45", or the start alone when no end time is known. */
export function slotHours(slot: Pick<ServiceSlot, "time" | "endTime">, locale: Locale): string {
  const start = formatClockTime(slot.time, locale);
  return slot.endTime ? `${start} – ${formatClockTime(slot.endTime, locale)}` : start;
}

/** Weekly service times, grouped under their weekday. */
export function ServiceTimes({
  slots,
  locale,
  emptyLabel,
}: {
  slots: ServiceSlot[];
  locale: Locale;
  emptyLabel: string;
}) {
  if (slots.length === 0) return <NotPublished>{emptyLabel}</NotPublished>;
  const weekdays = [...new Set(slots.map((slot) => slot.weekday))];

  return (
    <dl className="flex flex-col gap-4">
      {weekdays.map((weekday) => (
        <div key={weekday} className="flex flex-col gap-1">
          <dt className="text-body-sm font-semibold text-neutral-600 first-letter:uppercase">
            {formatWeekday(weekday, locale)}
          </dt>
          {slots
            .filter((slot) => slot.weekday === weekday)
            .map((slot) => (
              <dd key={slot.id} className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="text-body font-semibold whitespace-nowrap tabular-nums">{slotHours(slot, locale)}</span>
                {slot.label && <span className="text-body-sm text-neutral-600">{slot.label}</span>}
              </dd>
            ))}
        </div>
      ))}
    </dl>
  );
}
