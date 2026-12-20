import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { HR_TABS, isHrTab, type HrTab } from "@/modules/hr/model";
import { loadHr } from "@/modules/hr/queries";
import { OverviewView, RecruitmentView, SettingsView, StaffView, StructureView, type ViewContext } from "@/modules/hr/views-people";
import { AttendanceView, LeaveView, PayrollView, PerformanceView, TrainingView } from "@/modules/hr/views-work";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("hr");
  return { title: t("title") };
}

const id = (value: unknown) => (typeof value === "string" && UUID_SCHEMA.safeParse(value).success ? value : null);

/** People and HR administration: restricted to HR officers and designated leadership. */
export default async function HrPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("hr"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.can("hr.view")) {
    return (
      <>
        <NoAccess />
        <p className="text-body-sm text-neutral-700"><Link href="/me/hr" className="font-medium text-primary-700 hover:underline">{t("myHrLink")}</Link></p>
      </>
    );
  }
  const today = todayIn(church.timeZone);
  const year = Number(today.slice(0, 4));
  const allowed = HR_TABS.filter((tab) => (tab === "payroll" ? access.can("hr.payroll") || access.can("hr.approve") : tab === "settings" ? access.branchesFor("hr.manage").length > 0 : true));
  const requested: HrTab = isHrTab(query.tab) ? query.tab : "overview";
  const tab: HrTab = allowed.includes(requested) ? requested : "overview";
  const date = typeof query.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.d) && query.d <= today ? query.d : today;
  const data = await loadHr(access, tab, { vacancyId: id(query.v), date, cycleId: id(query.c), runId: id(query.r), year });
  if (!data) return <NoAccess />;
  const cycleId = id(query.c) ?? (tab === "performance" ? (data.cycles.find((row) => row.status === "open")?.id ?? null) : null);
  const finalData = tab === "performance" && !id(query.c) && cycleId ? await loadHr(access, tab, { vacancyId: null, date, cycleId, runId: null, year }) : data;
  if (!finalData) return <NoAccess />;
  const personQuery = typeof query.pq === "string" ? query.pq.trim().slice(0, 60) : "";
  const people =
    tab === "staff" && personQuery.length >= 2 && access.supabase && access.organizationId
      ? (((await access.supabase.rpc("hr_find_people", { p_organization_id: access.organizationId, p_query: personQuery })).data ?? []) as ViewContext["people"])
      : [];
  const context: ViewContext = { access, data: finalData, locale, today, year, formLabels, timeZone: church.timeZone, query, people };
  const views: Record<HrTab, (context: ViewContext) => Promise<React.ReactNode>> = {
    overview: OverviewView,
    staff: StaffView,
    structure: StructureView,
    recruitment: RecruitmentView,
    leave: LeaveView,
    attendance: AttendanceView,
    performance: PerformanceView,
    training: TrainingView,
    payroll: PayrollView,
    settings: SettingsView,
  };
  const View = views[tab];
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {!finalData.settings && tab !== "settings" && <Notice tone="pending">{t("notSetUp")}</Notice>}
      <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
        {allowed.map((value) => (
          <Link key={value} href={`/app/hr?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-primary-600 text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {t(`tabs.${value}`)}
          </Link>
        ))}
      </nav>
      {await View(context)}
      <p className="text-caption text-neutral-600">{t("privacy")}</p>
    </>
  );
}
