import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Badge } from "@/components/ui/status-chip";
import type { Locale } from "@/i18n/config";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { addDays, daysBetween } from "@/modules/activities/model";
import { CalendarDownload } from "@/modules/activities/client";
import { ActionForm, type ActionFormLabels } from "@/modules/cms/action-form";
import { Panel } from "@/modules/cms/ui";
import { whatsappLink } from "@/modules/members/celebrations";
import { markCalled, postponeCall, removeCall } from "./actions";
import { CallForm, type Contact } from "./call-form";
import { NotifyCard, type NotifyLabels } from "./notify-card";
import { callFile, sortCalls, type CallReminder } from "./model";

/** The pastor's memory aid: who to call back, why, and one press to call. */
export async function CallsPanel({ calls, contacts, publicKey, today, locale, canNote, timeZone, formLabels }: { calls: CallReminder[]; contacts: Contact[]; publicKey: string | null; today: string; locale: Locale; canNote: boolean; timeZone: string; formLabels: ActionFormLabels }) {
  const t = await getTranslations("planning.calls");
  const tomorrow = addDays(today, 1);
  const language = locale === "en" ? "en-GB" : "fr-FR";
  const { late, today: now, later, done } = sortCalls(calls, today);
  const labels = {
    name: t("name"), namePlaceholder: t("namePlaceholder"), phone: t("phone"), reason: t("reason"), reasonPlaceholder: t("reasonPlaceholder"), reasons: [t("reasons.prayer"), t("reasons.advice"), t("reasons.visit"), t("reasons.news")],
    when: t("when"), today: t("todayShort"), tomorrow: t("tomorrow"), time: t("time"), optional: t("optional"), add: t("add"), save: t("save"), pick: t("pick"), check: t("check"), manual: t("manual"),
    voice: { speak: t("voice.speak"), listening: t("voice.listening"), example: t("voice.example"), writeLabel: t("voice.writeLabel"), fill: t("voice.fill"), denied: t("voice.denied"), nothing: t("voice.nothing"), heard: t("voice.heard") },
  };
  const line = (row: CallReminder) => {
    const digits = row.phone?.replace(/[^\d+]/g, "");
    const whatsapp = whatsappLink(row.phone, "");
    const overdue = daysBetween(row.call_on, today);
    return (
      <li key={row.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
        <div className="flex flex-col gap-1">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body font-semibold text-neutral-900">
            {row.name}
            {overdue > 0 && <Badge tone="danger">{t("lateBy", { count: overdue })}</Badge>}
          </p>
          <p className="text-body-sm text-neutral-700">
            {[row.reason, overdue !== 0 ? formatLongDate(row.call_on, locale, "UTC") : null, row.call_at ? t("at", { time: row.call_at.slice(0, 5) }) : null, row.phone].filter(Boolean).join(" · ") || t("noDetail")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {digits && <a href={`tel:${digits}`} className={buttonClasses("primary")}>{t("call")}</a>}
          {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary")}>WhatsApp</a>}
          <ActionForm action={markCalled.bind(null, row.id, true)} labels={formLabels} submitLabel={t("done")} icon="check" variant="secondary" connected quiet />
          {row.call_on <= today && <ActionForm action={postponeCall.bind(null, row.id, tomorrow)} labels={formLabels} submitLabel={t("postpone")} variant="ghost" connected quiet />}
        </div>
        <details>
          <summary className="flex min-h-11 w-max cursor-pointer items-center text-body-sm font-semibold text-link">{t("more")}</summary>
          <div className="mt-2 flex flex-col gap-4 rounded-xl border border-neutral-200 p-4">
            <CallForm call={row} contacts={contacts} timeZone={timeZone} language={language} today={today} tomorrow={tomorrow} labels={labels} formLabels={formLabels} />
            <div className="flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-4">
              <CalendarDownload label={t("ring")} name="rappel.ics" content={callFile(row, t("ringTitle", { name: row.name }))} />
              {row.person_id && canNote && <Link href={`/app/care/appointments/person?m=${row.person_id}#note`} className={buttonClasses("secondary")}>{t("note")}</Link>}
              <ActionForm action={removeCall.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("removeConfirm", { name: row.name })} connected quiet />
            </div>
          </div>
        </details>
      </li>
    );
  };
  const group = (title: string, rows: CallReminder[]) =>
    rows.length > 0 && (
      <section className="flex flex-col gap-3">
        <h3 className="text-body font-bold text-neutral-900">{title} <span className="font-medium text-neutral-600">{rows.length}</span></h3>
        <ul className="flex flex-col divide-y divide-neutral-200">{rows.map(line)}</ul>
      </section>
    );
  const notify = Object.fromEntries((["title", "body", "on", "onBody", "enable", "disable", "test", "tested", "denied", "install", "unsupported", "failed", "wait"] as const).map((key) => [key, t(`notify.${key}`)])) as unknown as NotifyLabels;
  return (
    <>
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] [&>*]:min-w-0">
      <Panel title={t("newTitle")} description={t("private")}>
          <CallForm contacts={contacts} timeZone={timeZone} language={language} today={today} tomorrow={tomorrow} labels={labels} formLabels={formLabels} />
      </Panel>
      <Panel title={t("title")}>
        {late.length + now.length + later.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("none")}</p>
        ) : (
          <div className="flex flex-col gap-6">
            {group(t("late"), late)}
            {group(t("today"), now)}
            {group(t("later"), later)}
          </div>
        )}
        {done.length > 0 && (
          <details className="border-t border-neutral-200 pt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-body-sm font-semibold text-link">{t("doneList", { count: done.length })}</summary>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {done.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0 text-body-sm text-neutral-900">{row.name}<span className="block text-caption text-neutral-600">{[t("calledOn", { date: formatLongDate(new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(row.done_at!)), locale, "UTC") }), row.reason].filter(Boolean).join(" · ")}</span></span>
                  <ActionForm action={markCalled.bind(null, row.id, false)} labels={formLabels} submitLabel={t("again")} variant="ghost" connected quiet />
                </li>
              ))}
            </ul>
          </details>
        )}
      </Panel>
    </div>
    {publicKey && <NotifyCard publicKey={publicKey} locale={locale} labels={notify} />}
    </>
  );
}
