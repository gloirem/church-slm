import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { localizePath } from "@/lib/routing";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { answerTeam, cancelRegistration, registerMe } from "@/modules/events/actions";
import { eventTitle } from "@/modules/events/model";
import { loadMemberEvents } from "@/modules/events/queries";
import { money, PLAN_TONE, when } from "@/modules/events/views";
import { getMembersAccess } from "@/modules/members/access";
import { MEMBER_HOME } from "@/modules/portal/model";
import { requestOrigin } from "@/modules/website/site-files";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("events.me");
  return { title: t("title") };
}

/** A member's events: what they may register for, their tickets, and their team places. */
export default async function MyEventsPage() {
  const [church, locale, t, e, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("events.me"), getTranslations("events"), getFormLabels()]);
  const back = <Link href={MEMBER_HOME} className={buttonClasses("secondary")}>{t("back")}</Link>;
  if (!isModuleEnabled(church, "events")) return (<><PageHeader title={t("title")} actions={back} /><EmptyState title={t("notOffered")} /></>);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{e("preview")}</Notice>;
  await connection();
  const data = await loadMemberEvents(access);
  if (!data) return (<><PageHeader title={t("title")} actions={back} /><Notice tone="error">{t("failed")}</Notice></>);
  const origin = requestOrigin(church, (await headers()).get("host"));
  const mine = data.events.filter((row) => row.mine);
  const open = data.events.filter((row) => !row.mine && row.open);
  const qr = new Map(await Promise.all(mine.map(async (row) =>
    [row.mine!.ticket, await QRCode.toString(`${origin}${localizePath(locale, `/tickets/${row.mine!.ticket}`)}`, { type: "svg", margin: 1, width: 160 })] as const)));
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={back} />
      {!data.isMember && <Notice tone="info">{t("notMember")}</Notice>}
      <Panel title={t("tickets")}>
        {mine.length === 0 ? <p className="text-body-sm text-neutral-600">{t("noTickets")}</p> : (
          <ul className="flex flex-col gap-4">
            {mine.map((row) => (
              <li key={row.plan_id} className="flex flex-col gap-3 rounded-lg border border-neutral-200 p-4 sm:flex-row sm:items-center">
                {row.mine!.status === "registered" && (
                  <div className="w-36 shrink-0 self-center rounded-md bg-white p-1" role="img" aria-label={t("qr")} dangerouslySetInnerHTML={{ __html: qr.get(row.mine!.ticket) ?? "" }} />
                )}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-body font-semibold text-neutral-900">{eventTitle(row.title, locale)}</span>
                  <span className="text-body-sm text-neutral-700">{[when(row.starts_at, locale, church.timeZone), row.venue].filter(Boolean).join(" · ")}</span>
                  <span className="font-mono text-body-sm tracking-widest">{row.mine!.ticket}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={row.mine!.checked_in ? "success" : PLAN_TONE[row.mine!.status]}>{row.mine!.checked_in ? t("checkedIn") : e(`registrationStatus.${row.mine!.status}`)}</Badge>
                    {row.mine!.guests > 0 && <span className="text-caption text-neutral-600">{e("guests", { count: row.mine!.guests })}</span>}
                    {Number(row.fee) > 0 && row.mine!.status === "registered" && <span className="text-caption text-neutral-600">{t("fee", { amount: money(Number(row.fee) * (1 + row.mine!.guests), row.currency, locale) })}</span>}
                  </span>
                  {row.mine!.status === "waitlisted" && <p className="text-caption text-neutral-600">{t("waitlistNote")}</p>}
                  {!row.mine!.checked_in && row.plan_status === "approved" && new Date(row.starts_at) > new Date() && (
                    <ActionForm action={cancelRegistration.bind(null, row.mine!.id)} labels={formLabels} submitLabel={t("cancel")} variant="ghost" connected confirm={t("cancelConfirm")} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={t("open")} description={t("openBody")}>
        {open.length === 0 ? <p className="text-body-sm text-neutral-600">{t("noneOpen")}</p> : (
          <ul className="flex flex-col divide-y divide-neutral-200">
            {open.map((row) => (
              <li key={row.plan_id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-end sm:justify-between">
                <span className="min-w-0">
                  <span className="block text-body font-semibold text-neutral-900">{eventTitle(row.title, locale)}</span>
                  <span className="block text-body-sm text-neutral-700">{[when(row.starts_at, locale, church.timeZone), row.venue, e(`kinds.${row.kind}`)].filter(Boolean).join(" · ")}</span>
                  <span className="block text-caption text-neutral-600">
                    {[Number(row.fee) > 0 ? t("feeEach", { amount: money(Number(row.fee), row.currency, locale) }) : t("free"), row.full ? (row.waitlist ? t("fullWaitlist") : t("full")) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {(!row.full || row.waitlist) && (
                  <ActionForm action={registerMe.bind(null, row.plan_id)} labels={formLabels} submitLabel={row.full ? t("joinWaitlist") : t("register")} connected className="flex flex-wrap items-end gap-2">
                    {row.max_guests > 0 ? (
                      <Select id={`ev-me-guests-${row.plan_id}`} name="guests" label={t("guests")} defaultValue="0">
                        {Array.from({ length: row.max_guests + 1 }, (_, index) => <option key={index} value={index}>{index}</option>)}
                      </Select>
                    ) : <input type="hidden" name="guests" value="0" />}
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {data.team.length > 0 && (
        <Panel title={t("team")} description={t("teamBody")}>
          <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
            {data.team.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{eventTitle(row.event!.title, locale)}</span>
                  <span className="block text-caption text-neutral-600">{row.role} · {when(row.event!.starts_at, locale, church.timeZone)}</span>
                </span>
                {row.status === "invited" ? (
                  <span className="flex flex-wrap gap-2">
                    <ActionForm action={answerTeam.bind(null, row.id, true)} labels={formLabels} submitLabel={t("accept")} connected />
                    <ActionForm action={answerTeam.bind(null, row.id, false)} labels={formLabels} submitLabel={t("decline")} variant="secondary" connected />
                  </span>
                ) : <Badge tone={PLAN_TONE[row.status]}>{e(`team.status.${row.status}`)}</Badge>}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
