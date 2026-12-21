import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatShortDate, formatTime } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { answerMeeting, updateMeetingAction } from "@/modules/governance/actions";
import { MEETING_TONE } from "@/modules/governance/model";
import { loadMyMeetings } from "@/modules/governance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { MEMBER_HOME } from "@/modules/portal/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("governance.myMeetings");
  return { title: t("title") };
}

/** Meetings a person is invited to: agenda, answer, approved minutes and resolutions, and the actions given to them. */
export default async function MyMeetingsPage() {
  const [church, locale, t, g, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("governance.myMeetings"), getTranslations("governance"), getFormLabels()]);
  const back = <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>{t("back")}</Link>;
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{g("preview")}</Notice>;
  await connection();
  const data = await loadMyMeetings(access);
  if (!data) return (<><PageHeader title={t("title")} actions={back} /><Notice tone="error">{t("failed")}</Notice></>);
  const stamp = (value: string) => `${formatShortDate(value, locale, church.timeZone)} ${formatTime(value, locale, church.timeZone)}`;
  const open = data.actions.filter((a) => a.status === "open");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={back} />
      {open.length > 0 && (
        <Panel title={t("actionsTitle")} description={t("actionsBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {open.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium text-neutral-900">{a.title}</span>
                  <span className="block text-neutral-600">{a.meeting}{a.due_on ? ` · ${g("meetings.due", { date: formatShortDate(a.due_on, locale, "UTC") })}` : ""}</span>
                </span>
                <ActionForm action={updateMeetingAction.bind(null, a.id, "done")} labels={formLabels} submitLabel={t("markDone")} variant="secondary" connected quiet />
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {data.meetings.length === 0 ? (
        <EmptyState title={t("none")} description={t("noneBody")} />
      ) : (
        data.meetings.map((m) => (
          <Panel key={m.id} title={m.title} description={`${g(`bodies.${m.body as "board"}`)} · ${stamp(m.starts_at)}${m.location ? ` · ${m.location}` : ""}`}>
            <div className="flex flex-wrap gap-2">
              <Badge tone={MEETING_TONE[m.status]}>{g(`meetings.statuses.${m.status as "planned"}`)}</Badge>
              <Badge tone="neutral">{g(`inviteeRoles.${m.role as "member"}`)}</Badge>
              {m.status === "planned" && <Badge tone={MEETING_TONE[m.answer]}>{g(`meetings.answers.${m.answer as "invited"}`)}</Badge>}
            </div>
            {m.cancel_reason && <Notice tone="info" title={g("meetings.cancelledTitle")}>{m.cancel_reason}</Notice>}
            {m.online_link && m.status === "planned" && <a href={m.online_link} className="w-max text-body-sm text-link underline" rel="noopener noreferrer" target="_blank">{t("join")}</a>}
            {m.agenda.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-body-sm font-semibold text-neutral-900">{g("meetings.agendaTitle")}</p>
                <ol className="list-decimal pl-5 text-body-sm text-neutral-900">
                  {m.agenda.map((item, index) => <li key={index}>{item.title}{item.presenter ? ` · ${item.presenter}` : ""}</li>)}
                </ol>
              </div>
            )}
            {m.status === "planned" && (
              <div className="flex flex-wrap gap-3">
                {m.answer !== "accepted" && <ActionForm action={answerMeeting.bind(null, m.id, "accepted")} labels={formLabels} submitLabel={t("accept")} connected quiet />}
                {m.answer !== "declined" && <ActionForm action={answerMeeting.bind(null, m.id, "declined")} labels={formLabels} submitLabel={t("decline")} variant="secondary" connected quiet />}
              </div>
            )}
            {m.minutes && (
              <details>
                <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("minutes")}</summary>
                <div className="mt-3 whitespace-pre-line text-body text-neutral-900">{m.minutes}</div>
                {m.resolutions.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-2 text-body-sm">
                    {m.resolutions.map((r) => <li key={r.number}><span className="font-semibold">{r.number} · {r.title}</span> ({g(`outcomes.${r.outcome as "adopted"}`)}) — {r.text}</li>)}
                  </ul>
                )}
              </details>
            )}
            {m.status === "held" && !m.minutes && <p className="text-body-sm text-neutral-600">{t("minutesPending")}</p>}
          </Panel>
        ))
      )}
    </>
  );
}
