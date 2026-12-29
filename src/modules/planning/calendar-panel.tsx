import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { formatLongDate } from "@/lib/format";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { oneOf } from "@/modules/operations/model";
import { addCalendarEntry, removeCalendarEntry } from "./actions";
import { ENTRY_KINDS, groupByDay } from "./model";
import type { SharedCalendar } from "./queries";

/** One agenda for the coming weeks: the pastor's own, or one shared with the reader. */
export async function CalendarPanel({ calendar, locale, timeZone, today, formLabels }: { calendar: SharedCalendar; locale: Locale; timeZone: string; today: string; formLabels: ActionFormLabels }) {
  const t = await getTranslations("planning");
  const time = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return (
    <Panel title={calendar.mine ? t("agenda.mine") : t("agenda.of", { name: calendar.name })} description={calendar.mine ? t("agenda.bodyMine") : [t(calendar.detail === "busy" ? "agenda.bodyBusy" : calendar.canBook ? "agenda.bodyDelegate" : "agenda.bodyRead"), calendar.until ? t("agenda.until", { date: formatLongDate(calendar.until, locale, "UTC") }) : null].filter(Boolean).join(" ")}>
      {calendar.entries.length === 0 ? (
        <p className="text-body-sm text-neutral-600">{t(calendar.mine ? "agenda.none" : "agenda.noneOther")}</p>
      ) : (
        <div className="flex flex-col gap-5">
          {groupByDay(calendar.entries, timeZone).map(({ day, rows }) => (
            <section key={day} className="flex flex-col gap-2">
              <h3 className="text-body-sm font-semibold text-neutral-600">{formatLongDate(day, locale, "UTC")}</h3>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {rows.map((row) => (
                  <li key={row.entry_id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4">
                    <p className="shrink-0 text-body-sm text-neutral-600 tabular-nums sm:w-32">
                      {Date.parse(row.ends_at) - Date.parse(row.starts_at) >= 86_400_000 && time(row.starts_at) === time(row.ends_at) ? t("agenda.allDay") : `${time(row.starts_at)} – ${time(row.ends_at)}`}
                    </p>
                    <p className="min-w-0 flex-1 text-body text-neutral-900">
                      <span className="font-medium">{row.title ?? t("agenda.busy")}</span>
                      <span className="text-body-sm text-neutral-600">
                        {[row.source === "counselling" ? t("agenda.counselling") : row.title ? t(`kinds.${oneOf(ENTRY_KINDS, row.kind, "other")}`) : null, row.place].filter(Boolean).map((part) => ` · ${part}`).join("")}
                      </span>
                    </p>
                    {(row.conflict || (row.is_private && row.title)) && (
                      <div className="flex flex-wrap gap-2">
                        {row.conflict && <Badge tone="warning">{t("agenda.conflict")}</Badge>}
                        {row.is_private && row.title && <Badge tone="neutral">{t("agenda.private")}</Badge>}
                      </div>
                    )}
                    {calendar.mine && row.source === "entry" && (
                      <ActionForm action={removeCalendarEntry.bind(null, row.entry_id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("agenda.removeConfirm")} connected quiet />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {calendar.canBook && (
        <details className="rounded-md border border-neutral-200 p-4">
          <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("agenda.add")}</summary>
          <div className="mt-4">
            <ActionForm action={addCalendarEntry} labels={formLabels} submitLabel={t("agenda.addSubmit")} connected resetOnSuccess>
              <input type="hidden" name="owner" value={calendar.ownerId} />
              <Input id={`et_${calendar.ownerId}`} name="title" label={t("agenda.what")} maxLength={160} required />
              <div className="grid gap-4 md:grid-cols-4">
                <Input id={`ed_${calendar.ownerId}`} name="date" type="date" label={t("date")} defaultValue={today} required />
                <Input id={`ef_${calendar.ownerId}`} name="from" type="time" label={t("from")} required />
                <Input id={`eo_${calendar.ownerId}`} name="to" type="time" label={t("to")} required />
                <Select id={`ek_${calendar.ownerId}`} name="kind" label={t("agenda.kind")} defaultValue="meeting">
                  {ENTRY_KINDS.map((kind) => (
                    <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>
                  ))}
                </Select>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Input id={`ep_${calendar.ownerId}`} name="place" label={t("place")} optionalLabel={t("optional")} maxLength={200} />
                {calendar.mine && (
                  <Select id={`ev_${calendar.ownerId}`} name="visibility" label={t("agenda.visibility")} helper={t("agenda.visibilityHelper")} defaultValue="delegates">
                    <option value="delegates">{t("agenda.visible")}</option>
                    <option value="private">{t("agenda.private")}</option>
                  </Select>
                )}
              </div>
            </ActionForm>
          </div>
        </details>
      )}
    </Panel>
  );
}
