import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { AreaLines, BarPairs, Donut, Kpi, Ring } from "@/components/ui/charts";
import { Notice } from "@/components/ui/notice";
import { InstallApp } from "@/components/pwa/install-app";
import { getInstallLabels } from "@/components/pwa/install-labels";
import { PageHeader } from "@/components/ui/page-header";
import { departmentHref } from "@/modules/ministries/home";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatMonthYear, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { Panel } from "@/modules/cms/ui";
import { topSlices } from "@/modules/finance/model";
import { loadMyWorkspace, mainRole, PASTOR_ROLES } from "@/modules/admin/my-workspace";
import { FirstStepsCard, loadHomeHelp, TodoCard } from "@/modules/help/home-cards";
import { roleName } from "@/modules/governance/model";
import { getMembersAccess } from "@/modules/members/access";
import { CelebrationList } from "@/modules/members/celebration-list";
import { todayIn } from "@/modules/members/celebrations";
import { loadCelebrations } from "@/modules/members/celebrations-queries";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

interface Home {
  members: number | null;
  members_new_30d: number | null;
  followups_open: number | null;
  followups_late: number | null;
  by_branch: { branch_id: string; name: string; members: number; last_attendance: number | null }[];
  attendance: { date: string; adults: number; children: number; first_time: number }[] | null;
  upcoming: { id: string; title: string; date: string }[];
  readers_enrolled: number | null;
  readers_active_7d: number | null;
  prayer_open: number | null;
  finance_pending: number | null;
  finance_months: { month: string; income: number; expense: number }[] | null;
}

/** The whole church on one screen, from one database call. A figure the signed-in person may not see shows a dash. */
export default async function DashboardPage() {
  const [church, locale, t] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("dashboard")]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected || !access.supabase || !access.organizationId) {
    return (
      <>
        <PageHeader title={t("title")} description={church.name} />
        <Notice tone="info">{t("preview")}</Notice>
      </>
    );
  }
  await connection();
  const [{ data: raw }, celebrations, me, homeHelp] = await Promise.all([
    access.supabase.rpc("home_dashboard", { p_organization_id: access.organizationId }),
    access.can("persons.view") ? loadCelebrations(access, 7) : Promise.resolve(null),
    loadMyWorkspace(church.slug),
    loadHomeHelp(access, todayIn(church.timeZone)),
  ]);
  const home = raw as unknown as Home | null;
  const number = (value: number | null | undefined) => (value === null || value === undefined ? null : formatNumber(Number(value), locale));
  const short = (value: number) => formatNumber(Math.round(value), locale);
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const attendance = home?.attendance ?? [];
  const last = attendance[attendance.length - 1];
  const previous = attendance[attendance.length - 2];
  const lastTotal = last ? Number(last.adults) + Number(last.children) : null;
  const previousTotal = previous ? Number(previous.adults) + Number(previous.children) : null;
  const delta = lastTotal !== null && previousTotal ? Math.round(((lastTotal - previousTotal) * 1000) / previousTotal) / 10 : null;
  const late = Number(home?.followups_late ?? 0);
  const branches = home?.by_branch ?? [];
  const money = (home?.finance_months ?? []).some((month) => Number(month.income) > 0 || Number(month.expense) > 0);

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: church.timeZone }).format(new Date()));
  const salutation = hour < 12 ? t("hero.morning") : hour < 18 ? t("hero.afternoon") : t("hero.evening");
  // "Bonjour Pasteur Daniel — Extension de Kazembe": who is signed in, from the roles the church gave them.
  const role = me ? mainRole(me.roles) : null;
  const firstName = me?.person?.first_name ?? me?.displayName?.split(/\s+/)[0] ?? null;
  const isPastor = role !== null && (PASTOR_ROLES as readonly string[]).includes(role.code) && role.code !== "pastoral_counselor";
  const greeting = firstName ? `${salutation} ${isPastor ? t("hero.pastor", { name: firstName }) : firstName}` : salutation;
  const where = role?.scope_type === "branch" ? role.branch_name : (me?.person?.branch_name ?? null);
  const roleLine = role ? [roleName(role.name, locale), where].filter(Boolean).join(" — ") : null;
  const leading = (me?.departments ?? []).filter((department) => ["leader", "assistant", "secretary", "treasurer", "coordinator"].includes(department.role));
  const today = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: church.timeZone }).format(new Date());
  const totals = attendance.map((row) => Number(row.adults) + Number(row.children));
  const open = Number(home?.followups_open ?? 0);
  const enrolled = Number(home?.readers_enrolled ?? 0);
  const childShare = last ? Number(last.children) : 0;

  return (
    <>
      <InstallApp labels={await getInstallLabels()} />
      <section className="hero-card relative overflow-hidden rounded-[26px] px-6 py-6 text-white md:px-8 md:py-7">
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-5">
          <div className="flex max-w-2xl flex-col gap-1.5">
            <p className="text-body-sm font-medium text-white/75 first-letter:uppercase">{today}</p>
            <h1 className="text-display-sm font-bold tracking-tight !text-white">{greeting}</h1>
            {roleLine && <p className="text-body font-semibold text-white">{roleLine}</p>}
            <p className="text-body text-white/80">{t("subtitle", { church: church.name, count: branches.length })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {access.can("attendance.record") && (
              <Link href="/app/attendance" className="btn inline-flex min-h-11 items-center rounded-[14px] bg-white/15 px-5 text-body-sm font-semibold text-white ring-1 ring-white/30 backdrop-blur hover:bg-white/25">
                {t("recordAttendance")}
              </Link>
            )}
            {access.can("persons.create") && (
              <Link href="/app/members/new" className="btn inline-flex min-h-11 items-center rounded-[14px] bg-white px-5 text-body-sm font-semibold text-neutral-900 shadow-elev-2 hover:bg-white/90">
                {t("addMember")}
              </Link>
            )}
          </div>
        </div>
      </section>

      {homeHelp && (
        <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          {await TodoCard({ data: homeHelp, celebrations: celebrations?.rows?.length ?? 0 })}
          {me && (await FirstStepsCard({ me, facts: homeHelp.todo.facts }))}
        </div>
      )}

      {(me?.departments.length ?? 0) > 0 && (
        <Panel title={t("myDepartments.title")} description={leading.length > 0 ? t("myDepartments.leadBody") : t("myDepartments.body")}>
          <ul className="flex flex-wrap gap-2">
            {me!.departments.map((department) => (
              <li key={department.id}>
                <Link href={departmentHref(department, me!.held.has("evangelism.view"))} className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-neutral-200 bg-neutral-0 px-4 text-body-sm font-semibold text-neutral-900 hover:border-brand/40 hover:bg-brand-soft">
                  {department.name}
                  <span className="text-caption font-medium text-neutral-500">{t(`myDepartments.roles.${department.role}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi icon="users" label={t("kpi.members")} value={number(home?.members)} note={home?.members_new_30d ? t("kpi.newMembers", { count: Number(home.members_new_30d) }) : undefined} tone="good" />
        <Kpi icon="calendar" label={t("kpi.attendance")} value={number(lastTotal)} note={delta === null ? undefined : `${delta > 0 ? "+" : ""}${formatNumber(delta, locale, 1)} %`} tone={delta !== null && delta < 0 ? "bad" : "good"} trend={totals.length > 2 ? totals : undefined} />
        <Kpi icon="pin" label={t("kpi.followups")} value={number(home?.followups_open)} note={late > 0 ? t("kpi.late", { count: late }) : home?.followups_open ? t("kpi.onTime") : undefined} tone={late > 0 ? "warn" : "good"} />
        <Kpi icon="book" label={t("kpi.readers")} value={number(home?.readers_active_7d)} note={home?.readers_enrolled ? t("kpi.enrolled", { count: Number(home.readers_enrolled) }) : undefined} />
        <Kpi icon="heart" label={t("kpi.prayer")} value={number(home?.prayer_open)} note={Number(home?.prayer_open ?? 0) > 0 ? t("kpi.toFollow") : undefined} tone="warn" />
        <Kpi icon="wallet" label={t("kpi.finance")} value={number(home?.finance_pending)} note={Number(home?.finance_pending ?? 0) > 0 ? t("kpi.toValidate") : home?.finance_pending === 0 ? t("kpi.upToDate") : undefined} tone={Number(home?.finance_pending ?? 0) > 0 ? "warn" : "good"} />
      </dl>

      {(enrolled > 0 || open > 0 || (lastTotal ?? 0) > 0) && (
        <Panel title={t("health.title")} description={t("health.body")}>
          <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
            {enrolled > 0 && <Ring label={t("health.readers")} value={Number(home?.readers_active_7d ?? 0)} of={enrolled} caption={t("health.readersOf", { count: enrolled })} color={1} />}
            {open > 0 && <Ring label={t("health.followups")} value={open - late} of={open} caption={t("health.followupsOf", { count: open })} color={0} />}
            {(lastTotal ?? 0) > 0 && <Ring label={t("health.children")} value={childShare} of={lastTotal ?? 0} caption={t("health.childrenOf", { count: lastTotal ?? 0 })} color={3} />}
            {(lastTotal ?? 0) > 0 && Number(home?.members ?? 0) > 0 && <Ring label={t("health.presence")} value={lastTotal ?? 0} of={Number(home?.members ?? 0)} caption={t("health.presenceOf", { count: Number(home?.members ?? 0) })} color={2} />}
          </div>
        </Panel>
      )}

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr] [&>*]:min-w-0">
        <Panel title={t("charts.attendance")} description={t("charts.attendanceBody")}>
          {attendance.length < 2 ? (
            <p className="text-body-sm text-neutral-600">{home?.attendance === null ? t("noAccess") : t("charts.attendanceEmpty")}</p>
          ) : (
            <AreaLines label={t("charts.attendance")} format={short} labels={attendance.map((row) => day.format(new Date(`${row.date}T00:00:00Z`)))} series={[{ name: t("charts.adults"), values: attendance.map((row) => Number(row.adults)) }, { name: t("charts.children"), values: attendance.map((row) => Number(row.children)) }]} />
          )}
        </Panel>
        <Panel title={t("charts.branches")} description={home?.members === null || home?.members === undefined ? undefined : t("charts.branchesBody", { count: Number(home.members) })}>
          {branches.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("noAccess")}</p>
          ) : (
            <Donut label={t("charts.branches")} format={short} centre={number(home?.members) ?? undefined} slices={topSlices(branches.map((branch) => ({ label: branch.name, value: Number(branch.members) })), 5, t("other"))} />
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr] [&>*]:min-w-0">
        <Panel title={t("charts.finance")} description={t("charts.financeBody")}>
          {home?.finance_months === null || home?.finance_months === undefined ? (
            <p className="text-body-sm text-neutral-600">{t("noAccess")}</p>
          ) : !money ? (
            <p className="text-body-sm text-neutral-600">{t("charts.financeEmpty")}</p>
          ) : (
            <BarPairs label={t("charts.finance")} names={[t("charts.income"), t("charts.expense")]} format={short} data={home.finance_months.map((month) => ({ label: formatMonthYear(month.month, locale).slice(0, 3), a: Number(month.income), b: Number(month.expense) }))} />
          )}
          {access.can("finance.view") && (
            <Link href="/app/finance" className="text-body-sm font-semibold text-link underline underline-offset-4">
              {t("charts.openFinance")}
            </Link>
          )}
        </Panel>
        <Panel title={t("upcoming.title")}>
          {(home?.upcoming ?? []).length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("upcoming.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {(home?.upcoming ?? []).map((service) => (
                <li key={service.id} className="py-2.5 first:pt-0 last:pb-0">
                  <Link href={`/app/attendance/${service.id}`} className="text-body-sm font-semibold text-link underline underline-offset-4">
                    {service.title}
                  </Link>
                  <span className="block text-caption text-neutral-600">{formatLongDate(service.date, locale, "UTC")}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {celebrations && !celebrations.failed && (
        <Panel title={t("celebrations.title")}>
          {celebrations.rows.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("celebrations.none")}</p>
          ) : (
            <CelebrationList rows={celebrations.rows.slice(0, 6)} today={todayIn(church.timeZone)} locale={locale} church={church.name} compact />
          )}
          <Link href="/app/members/celebrations" className="text-body-sm font-semibold text-link underline underline-offset-4">
            {t("celebrations.all")}
          </Link>
        </Panel>
      )}

      {branches.length > 0 && (
        <Panel title={t("branches.title")}>
          <div className="overflow-x-auto">
            <table className="w-full text-body-sm tabular-nums">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("branches.name")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("kpi.members")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("branches.attendance")}</th>
                  <th className="py-2 pl-3 font-medium">{t("branches.rate")}</th>
                </tr>
              </thead>
              <tbody>
                {branches.map((branch) => {
                  const rate = branch.last_attendance !== null && Number(branch.members) > 0 ? Math.round((Number(branch.last_attendance) * 100) / Number(branch.members)) : null;
                  return (
                    <tr key={branch.branch_id} className="border-b border-neutral-200 last:border-0">
                      <td className="py-2.5 pr-3 font-medium text-neutral-900">{branch.name}</td>
                      <td className="px-3 py-2.5 text-right">{number(branch.members)}</td>
                      <td className="px-3 py-2.5 text-right">{number(branch.last_attendance) ?? "—"}</td>
                      <td className="py-2.5 pl-3">
                        {rate === null ? (
                          "—"
                        ) : (
                          <span className="flex items-center gap-2">
                            <span className="h-2 w-24 overflow-hidden rounded-full bg-neutral-100">
                              <span className="block h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, background: "var(--chart-2)" }} />
                            </span>
                            {rate} %
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
