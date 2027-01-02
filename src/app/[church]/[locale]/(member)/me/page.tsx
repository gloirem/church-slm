import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { InstallApp } from "@/components/pwa/install-app";
import { getInstallLabels } from "@/components/pwa/install-labels";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon, type IconName } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate } from "@/lib/format";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { isStudentHere } from "@/modules/academy/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, Panel } from "@/modules/cms/ui";
import { eventTitle } from "@/modules/events/model";
import { loadMemberEvents } from "@/modules/events/queries";
import { when } from "@/modules/events/views";
import { loadMyEntrusted } from "@/modules/interviews/followup-queries";
import { loadMyMeetings } from "@/modules/governance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { applyForMembership, withdrawApplication } from "@/modules/members/lifecycle-actions";
import { isMemberStatus } from "@/modules/members/model";
import { answerAssignment, setTaskStatus } from "@/modules/operations/actions";
import { oneOf, SERVICE_ROLES } from "@/modules/operations/model";
import { STAFF_HOME, STUDENT_HOME } from "@/modules/portal/model";
import { loadPortal } from "@/modules/portal/queries";
import { getReportLabels } from "@/modules/service/labels";
import { loadMyService } from "@/modules/service/queries";
import { loadWorshipDepartments } from "@/modules/worship/queries";
import { ServiceOutbox } from "@/modules/service/report-form";
import { completionPercent, todayIn } from "@/modules/reading/model";
import { loadMyReading } from "@/modules/reading/queries";

/** Rendered on request, under the reader's own session. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("portal");
  return { title: t("title") };
}

/** Home of the member app: today's reading, the services of the church, and what is waiting for an answer. */
export default async function MemberHomePage() {
  const [church, locale, t, a, o, formLabels, install] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("portal"),
    getTranslations("portal.app"),
    getTranslations("operations"),
    getFormLabels(),
    getInstallLabels(),
  ]);
  await connection();
  const access = await getMembersAccess(church.slug);
  const [portal, reading, events, meetings, service, entrusted, calendars, worship] = await Promise.all([
    loadPortal(church.slug),
    loadMyReading(church.slug, todayIn(church.timeZone), church.timeZone),
    isModuleEnabled(church, "events") ? loadMemberEvents(access) : Promise.resolve(null),
    loadMyMeetings(access),
    loadMyService(access),
    loadMyEntrusted(access),
    access.supabase && access.organizationId ? access.supabase.rpc("my_calendars", { p_organization_id: access.organizationId }) : Promise.resolve({ data: [] }),
    isModuleEnabled(church, "ministries") ? loadWorshipDepartments(access) : Promise.resolve([]),
  ]);
  if (portal.state === "preview" || portal.state === "signedOut") return null;
  if (portal.state === "failed") return <Notice tone="error">{t("failed")}</Notice>;
  if (portal.state === "noRecord" && !portal.staff && isModuleEnabled(church, "academy") && (await isStudentHere(access))) redirect(localizePath(locale, STUDENT_HOME));

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: church.timeZone }).format(new Date()));
  const firstName = portal.state === "ready" ? portal.person.first_name : null;
  const hello = hour >= 18 || hour < 4 ? "evening" : "day";
  const now = new Date();
  const next = (events?.events ?? [])
    .filter((row) => new Date(row.starts_at) > now && (row.open || (row.mine && ["registered", "waitlisted"].includes(row.mine.status))))
    .sort((x, y) => x.starts_at.localeCompare(y.starts_at))
    .slice(0, 2);
  const waitingMeetings = meetings ? meetings.meetings.filter((row) => row.status === "planned").length + meetings.actions.filter((row) => row.status === "open").length : 0;

  const toFollow = (entrusted ?? []).filter((row) => row.status === "open").length;
  const shared = (calendars.data ?? []).filter((row) => !row.mine).length;

  const tiles: { key: string; href: string; icon: IconName; count?: number }[] = [
    ...(isModuleEnabled(church, "pastoralCare") ? [{ key: "care", href: "/me/care", icon: "heart" as const }] : []),
    { key: "formation", href: "/me/formation", icon: "drop" },
    ...(isModuleEnabled(church, "academy") ? [{ key: "academy", href: STUDENT_HOME, icon: "cap" as const }] : []),
    { key: "giving", href: "/me/giving", icon: "gift" },
    ...(meetings && meetings.meetings.length > 0 ? [{ key: "meetings", href: "/me/meetings", icon: "users" as const, count: waitingMeetings }] : []),
    ...((entrusted ?? []).length > 0 ? [{ key: "entrusted", href: "/me/entrusted", icon: "users" as const, count: toFollow }] : []),
    ...(worship.some((row) => row.member) ? [{ key: "worship", href: "/me/worship", icon: "audio" as const }] : []),
    ...(shared > 0 ? [{ key: "agenda", href: "/me/agenda", icon: "calendar" as const }] : []),
  ];

  const todays = reading.state === "reading" ? (reading.days.find((day) => day.day_number === reading.todayDay) ?? null) : null;
  const percent = reading.state === "reading" ? completionPercent(reading.done.length, reading.days.length) : 0;
  const readToday = reading.state === "reading" && todays !== null && reading.done.includes(todays.day_number);
  const serving = service !== null && service.departments.length > 0;
  const toFix = service?.reports.filter((row) => row.state === "returned").length ?? 0;
  const [sv, reportLabels] = await Promise.all([getTranslations("service"), getReportLabels()]);
  const inApp = reading.state === "reading" && reading.ownPace && Boolean(church.bibleApp);

  return (
    <>
      <section className="member-hero">
        <div className="min-w-0">
          <h1>{firstName ? a(`hello.${hello}`, { name: firstName }) : a(`helloPlain.${hello}`)}</h1>
          <p>{portal.state === "ready" ? [portal.member?.member_number, portal.branchName].filter(Boolean).join(" · ") : church.name}</p>
        </div>
      </section>

      {(reading.state === "reading" || reading.state === "choose") && (
        <section className="member-today" aria-labelledby="today">
          <div className="flex items-center justify-between gap-3">
            <h2 id="today" className="text-body-sm font-semibold text-neutral-600">{t("reading.today")}</h2>
            {readToday && <Badge tone="success" icon="check">{t("reading.done")}</Badge>}
          </div>
          <p className="text-[1.625rem] leading-tight font-extrabold tracking-[-0.03em] text-neutral-900">{todays ? todays.reference : reading.state === "choose" ? a("startReading") : reading.plan.title}</p>
          {reading.state === "reading" && (
            <div className="flex items-center gap-3">
              <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={reading.plan.title} className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-200">
                <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
              </div>
              <span className="text-body-sm font-semibold text-neutral-700">{a("readings", { done: reading.done.length, total: reading.days.length })}</span>
            </div>
          )}
          {inApp ? (
            // A plain link: opening it makes a one-time pass, so it must never be fetched ahead.
            <a href={`/${locale}/me/reading/app`} target="_blank" rel="noopener" className={buttonClasses("primary", "w-full")}>{a("readNow")}</a>
          ) : (
            <Link href="/me/reading" className={buttonClasses("primary", "w-full")}>{reading.state === "choose" ? t("reading.open") : a("readNow")}</Link>
          )}
        </section>
      )}

      {portal.state === "noRecord" && (
        <EmptyState title={t("noRecord.title")} description={portal.staff ? t("noRecord.staff") : t("noRecord.body", { church: church.name })} />
      )}

      {serving && (
        <section className="member-service" aria-labelledby="serving">
          <div className="min-w-0 flex-1">
            <h2 id="serving" className="text-body-lg font-extrabold tracking-tight">{sv("card.title")}</h2>
            <p>{service.departments.length <= 2 ? service.departments.map((row) => row.name).join(" · ") : sv("card.body")}</p>
            {toFix > 0 && <Badge tone="warning">{sv("card.fix", { count: toFix })}</Badge>}
          </div>
          <Link href="/me/service" className="student-go">{sv("card.open")}</Link>
        </section>
      )}
      {serving && <ServiceOutbox waiting={reportLabels.waiting} errors={reportLabels.errors} />}

      <nav aria-label={a("services")}>
        <ul className="member-tiles">
          {tiles.map((tile) => (
            <li key={tile.key}>
              <Link href={tile.href}>
                <span className="member-tiles__icon" data-tile={tile.key}>
                  <Icon name={tile.icon} className="size-7" />
                  {tile.count ? <b>{tile.count}</b> : null}
                </span>
                {a(`tiles.${tile.key as "care" | "formation" | "academy" | "giving" | "meetings" | "entrusted" | "worship" | "agenda"}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <InstallApp labels={install} />

      {portal.state === "ready" && !(portal.member && isMemberStatus(portal.member.status) && portal.member.status === "active") && (
        <Panel title={t("application.title")}>
          {portal.application ? (
            <>
              <Notice tone="pending">{t("application.pending", { date: formatLongDate(portal.application.applied_on, locale, "UTC") })}</Notice>
              <ActionForm action={withdrawApplication.bind(null, portal.application.id)} labels={formLabels} submitLabel={t("application.withdraw")} variant="secondary" confirm={t("application.withdrawConfirm")} connected quiet />
            </>
          ) : (
            <>
              <p className="text-body text-neutral-900">{t("application.body", { church: church.name })}</p>
              <ActionForm action={applyForMembership} labels={formLabels} submitLabel={t("application.submit")} connected quiet />
            </>
          )}
        </Panel>
      )}


      {portal.state === "ready" && portal.assignments.length > 0 && (
        <Panel title={t("service.title")} description={t("service.body")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {portal.assignments.map((row) => (
              <li key={row.assignment_id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-col gap-1">
                  <p className="text-body font-medium text-neutral-900">
                    {row.title} · {o(`roles.${oneOf(SERVICE_ROLES, row.role, "other")}`)}
                  </p>
                  <p className="text-body-sm text-neutral-600">
                    {[formatLongDate(row.held_on, locale, "UTC"), row.starts_at?.slice(0, 5), row.venue].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {row.status === "assigned" ? (
                  <div className="flex flex-wrap items-start gap-3">
                    <ActionForm action={answerAssignment.bind(null, row.assignment_id, "confirmed")} labels={formLabels} submitLabel={t("service.confirm")} connected quiet />
                    <ActionForm action={answerAssignment.bind(null, row.assignment_id, "substitute_requested")} labels={formLabels} submitLabel={t("service.substitute")} variant="secondary" connected quiet />
                    <ActionForm action={answerAssignment.bind(null, row.assignment_id, "declined")} labels={formLabels} submitLabel={t("service.decline")} variant="ghost" confirm={t("service.declineConfirm")} connected quiet />
                  </div>
                ) : (
                  <div>
                    <Badge tone={row.status === "confirmed" ? "success" : "neutral"}>{o(`answers.${row.status === "confirmed" ? "confirmed" : row.status === "declined" ? "declined" : "substitute_requested"}`)}</Badge>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {portal.state === "ready" && portal.tasks.length > 0 && (
        <Panel title={t("tasks.title")}>
          <ul className="flex flex-col divide-y divide-neutral-200">
            {portal.tasks.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <p className="min-w-0 flex-1 text-body text-neutral-900">
                  <span className="font-medium">{task.title}</span>
                  {task.due_on && <span className="text-body-sm text-neutral-600"> · {formatLongDate(task.due_on, locale, "UTC")}</span>}
                </p>
                <ActionForm action={setTaskStatus.bind(null, task.id, "done")} labels={formLabels} submitLabel={t("tasks.done")} variant="secondary" connected quiet />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {next.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="coming">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="coming" className="text-h3 font-extrabold tracking-tight text-neutral-900">{a("coming")}</h2>
            <Link href="/me/events" className="flex min-h-11 items-center text-body-sm font-semibold text-link">{a("seeAll")}</Link>
          </div>
          <ul className="member-rows">
            {next.map((row) => (
              <li key={row.plan_id}>
                <Link href="/me/events" className="member-row">
                  <span className="member-date" aria-hidden="true">
                    <b>{new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: church.timeZone }).format(new Date(row.starts_at))}</b>
                    {new Intl.DateTimeFormat(locale, { month: "short", timeZone: church.timeZone }).format(new Date(row.starts_at))}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{eventTitle(row.title, locale)}</span>
                    <span className="block text-body-sm text-neutral-600">{[when(row.starts_at, locale, church.timeZone), row.venue].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Icon name="chevron" className="size-4 text-neutral-500" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {portal.staff && (
        <ul className="member-rows">
          <li>
            <Link href={STAFF_HOME} className="member-row">
              <Icon name="chart" className="size-5 text-brand" />
              <span className="flex-1">{t("staffLink")}</span>
              <Icon name="chevron" className="size-4 text-neutral-500" />
            </Link>
          </li>
        </ul>
      )}
    </>
  );
}
