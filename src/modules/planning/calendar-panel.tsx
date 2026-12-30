import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { formatLongDate } from "@/lib/format";
import { addDays } from "@/modules/activities/model";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { oneOf } from "@/modules/operations/model";
import { removeCalendarEntry } from "./actions";
import { AgendaForm } from "./agenda-form";
import { ENTRY_KINDS, groupByDay } from "./model";
import type { SharedCalendar } from "./queries";

/** One agenda for the coming weeks: the pastor's own, or one shared with the reader. */
export async function CalendarPanel({ calendar, locale, timeZone, today, formLabels }: { calendar: SharedCalendar; locale: Locale; timeZone: string; today: string; formLabels: ActionFormLabels }) {
  const t = await getTranslations("planning");
  const time = (iso: string) => new Intl.DateTimeFormat(locale, { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const local = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(" ", "T");
  return (
    <Panel title={calendar.mine ? t("agenda.mine") : t("agenda.of", { name: calendar.name })} description={calendar.mine ? t("agenda.bodyMine") : [t(calendar.detail === "busy" ? "agenda.bodyBusy" : calendar.canBook ? "agenda.bodyDelegate" : "agenda.bodyRead"), calendar.until ? t("agenda.until", { date: formatLongDate(calendar.until, locale, "UTC") }) : null].filter(Boolean).join(" ")}>
      {calendar.canBook && (
        <AgendaForm
          owner={calendar.ownerId}
          mine={calendar.mine}
          kinds={ENTRY_KINDS.map((kind) => ({ value: kind, text: t(`kinds.${kind}`) }))}
          taken={calendar.entries.map((row) => ({ from: local(row.starts_at), to: local(row.ends_at), text: `${time(row.starts_at)} – ${time(row.ends_at)}, ${row.title ?? t("agenda.busy")}` }))}
          today={today}
          tomorrow={addDays(today, 1)}
          lastDay={addDays(today, 20)}
          timeZone={timeZone}
          language={locale === "en" ? "en-US" : "fr-FR"}
          labels={{
            what: t("agenda.what"), whatExample: t("agenda.whatExample"), date: t("date"), today: t("calls.todayShort"), tomorrow: t("calls.tomorrow"), from: t("from"), to: t("to"), kind: t("agenda.kind"), place: t("place"), optional: t("optional"), privately: t("agenda.privately"), add: t("agenda.addSubmit"), manual: t("calls.manual"), check: t("agenda.check"), noHour: t("agenda.noHour"), noTitle: t("agenda.noTitle"), taken: t("agenda.taken"), far: t("agenda.far"),
            voice: { speak: t("calls.voice.speak"), listening: t("calls.voice.listening"), example: t("agenda.example"), writeLabel: t("calls.voice.writeLabel"), fill: t("calls.voice.fill"), denied: t("calls.voice.denied"), nothing: t("calls.voice.nothing"), heard: t("calls.voice.heard") },
          }}
          formLabels={formLabels}
        />
      )}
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
    </Panel>
  );
}
