import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { eventTitle, isPlanTab, PLAN_TABS, type PlanTab } from "@/modules/events/model";
import {
  BudgetView, DoorView, LogisticsView, PlanHeader, PlanTabView, ProgrammeView, RegistrationsView, ResultsView, TeamView, type PlanView,
} from "@/modules/events/plan-views";
import { loadPlan } from "@/modules/events/queries";
import { getMembersAccess } from "@/modules/members/access";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("events");
  return { title: t("plan.title"), robots: { index: false } };
}

/** One event: plan and approval, programme, team, budget, registrations, door, rooms and tasks, results. */
export default async function EventPlanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([params, searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("events"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!UUID_SCHEMA.safeParse(id).success) return <NoAccess />;
  const requested: PlanTab = isPlanTab(query.tab) ? query.tab : "plan";
  const probe = await loadPlan(access, id, "plan", { query: "", personQuery: "" });
  if (!probe) return <NoAccess />;
  const branch = probe.plan.branch_id;
  const inBranch = (permission: "events.view" | "events.manage" | "events.approve") => access.branchesFor(permission).some((row) => row.id === branch);
  const staff = probe.can.manage || inBranch("events.view") || inBranch("events.approve");
  const allowed = PLAN_TABS.filter((tab) => tab === "plan" || tab === "programme" || (tab === "door" ? probe.can.checkIn : staff));
  const tab: PlanTab = allowed.includes(requested) ? requested : "plan";
  const data = tab === "plan" ? probe : await loadPlan(access, id, tab, {
    query: typeof query.q === "string" ? query.q : "", personQuery: typeof query.pq === "string" ? query.pq : "",
  });
  if (!data) return <NoAccess />;
  const path = `/app/events/${id}`;
  const context: PlanView = { access, data, locale, timeZone: church.timeZone, formLabels, query, path };
  const views: Record<PlanTab, (context: PlanView) => Promise<React.ReactNode>> = {
    plan: PlanTabView, programme: ProgrammeView, team: TeamView, budget: BudgetView, registrations: RegistrationsView, door: DoorView, logistics: LogisticsView, results: ResultsView,
  };
  const View = views[tab];
  return (
    <>
      <PageHeader title={data.event ? eventTitle(data.event.title, locale) : t("plan.title")} actions={<Link href="/app/events?tab=events" className={buttonClasses("secondary")}>{t("back")}</Link>} />
      {await PlanHeader(context)}
      <nav aria-label={t("plan.tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
        {allowed.map((value) => (
          <Link key={value} href={`${path}?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-primary-600 text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {t(`plan.tabs.${value}`)}
          </Link>
        ))}
      </nav>
      {await View(context)}
      {data.event && <DeleteRecord kind="event" id={data.event.id} allowed={access.can("events.manage")} redirectTo="/app/events?tab=events" />}
    </>
  );
}
