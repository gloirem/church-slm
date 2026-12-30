import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/components/ui/cn";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { addDays, defaultYear, yearOf } from "@/modules/activities/model";
import { editsCalendar, loadActivities, loadActivityParts, seesCalendar } from "@/modules/activities/queries";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { loadPeople } from "@/modules/operations/queries";
import {
  createYearPlan,
  saveYearPlanMonth,
  updateYearPlan,
} from "@/modules/planning/actions";
import { CallsPanel } from "@/modules/planning/calls-panel";
import { ChurchDays, ProgrammePanel } from "@/modules/planning/programme-panel";
import { PLANNING_TABS, type PlanningTab } from "@/modules/planning/model";
import { CalendarPanel } from "@/modules/planning/calendar-panel";
import { SharePanel } from "@/modules/planning/share-panel";
import { loadCalendars, loadCalls, loadContacts, loadPlanning, loadPublicKey, loadSermonDrafts } from "@/modules/planning/queries";
import { PreachingPanel } from "@/modules/planning/preaching-panel";
import { todayIn } from "@/modules/reading/model";

type Props = PageProps<"/[church]/[locale]/app/planning">;

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("planning");
  return { title: t("title") };
}

/** Pastoral planning, one part at a time: who to call back, the year, the agenda, the preaching. */
export default async function PlanningPage({ searchParams }: Props) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("planning"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return access.can("planning.view") || access.can("planning.calendar") ? <Notice tone="info">{t("preview")}</Notice> : <NoAccess />;
  await connection();
  const today = todayIn(church.timeZone);
  const from = new Date(`${today}T00:00:00Z`).toISOString();
  const to = new Date(Date.parse(from) + 21 * 86_400_000).toISOString();
  const canView = access.can("planning.view");
  const canManage = access.can("planning.manage");
  const canDraft = access.can("sermons.draft");
  const keepsAgenda = access.can("planning.calendar");
  const seesYear = canView || seesCalendar(access);
  const [agenda, calls] = await Promise.all([loadCalendars(access, from, to), keepsAgenda ? loadCalls(access) : []]);
  const open: Record<PlanningTab, boolean> = { calls: keepsAgenda, programme: seesYear, agenda: agenda.calendars.length > 0, preaching: canView || canDraft };
  const tabs = PLANNING_TABS.filter((key) => open[key]);
  if (tabs.length === 0) return <NoAccess />;
  const asked = Array.isArray(query.v) ? query.v[0] : query.v;
  const tab = tabs.find((key) => key === asked) ?? tabs[0];
  const [planning, drafts, people, contacts, activities, publicKey] = await Promise.all([
    canView && (tab === "preaching" || tab === "programme") ? loadPlanning(access, today) : null,
    canDraft && tab === "preaching" ? loadSermonDrafts(access) : [],
    canManage && tab === "preaching" ? loadPeople(access) : [],
    tab === "calls" ? loadContacts(access) : [],
    seesCalendar(access) && (tab === "programme" || tab === "agenda") ? loadActivities(access) : [],
    tab === "calls" ? loadPublicKey(access) : null,
  ]);
  const thisYear = Number(today.slice(0, 4));
  const years = [...new Set([thisYear, thisYear + 1, ...activities.map(yearOf)])].sort();
  const askedYear = Number(Array.isArray(query.y) ? query.y[0] : query.y);
  const year = years.includes(askedYear) ? askedYear : defaultYear(today, activities.map(yearOf));
  const ofYear = activities.filter((row) => yearOf(row) === year);
  const { speakers } = await loadActivityParts(access, tab === "programme" ? ofYear.map((row) => row.id) : []);
  const editBranches = access.branches.filter((branch) => ["events.manage", "events.approve"].some((code) => access.branchesFor(code as "events.manage").some((row) => row.id === branch.id)));
  const waiting = calls.filter((row) => !row.done_at && row.call_on <= today).length;
  const manageBranches = access.branchesFor("planning.manage");
  const orgManager = manageBranches.length === access.branches.length && canManage;
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const monthName = (month: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, month - 1, 1)));
  const ownCalendar = agenda.calendars.find((calendar) => calendar.mine);

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />

      <nav aria-label={t("title")} className="flex flex-wrap gap-2 print:hidden">
        {tabs.map((key) => (
          <Link key={key} href={`/app/planning?v=${key}`} aria-current={key === tab ? "page" : undefined} className={cn("flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 text-body-sm font-bold", key === tab ? "border-transparent text-white" : "border-neutral-300 bg-neutral-0 text-neutral-800 hover:bg-neutral-50")} style={key === tab ? { background: "var(--button-fill)" } : undefined}>
            {t(`tabs.${key}`)}
            {key === "calls" && waiting > 0 && <span className="rounded-full bg-danger px-2 text-caption text-white">{waiting}</span>}
          </Link>
        ))}
      </nav>

      {tab === "calls" && <CallsPanel calls={calls} contacts={contacts} publicKey={publicKey} today={today} locale={locale} timeZone={church.timeZone} canNote={access.can("care.appointments.manage") || access.can("care.interviews.all")} formLabels={formLabels} />}

      {tab === "programme" && seesCalendar(access) && <ProgrammePanel activities={ofYear} speakers={speakers} year={year} years={years} today={today} branches={editsCalendar(access) ? editBranches : []} locale={locale} formLabels={formLabels} />}

      {tab === "agenda" && <ChurchDays activities={activities.filter((row) => row.status !== "cancelled" && row.starts_on <= addDays(today, 20) && row.ends_on >= today)} locale={locale} />}
      {tab === "agenda" && agenda.calendars.map((calendar) => <CalendarPanel key={calendar.ownerId} calendar={calendar} locale={locale} timeZone={church.timeZone} today={today} formLabels={formLabels} />)}

      {tab === "agenda" && ownCalendar && <SharePanel entries={ownCalendar.entries} shares={agenda.shares} accounts={agenda.accounts} me={access.userId ?? null} church={church} locale={locale} today={today} formLabels={formLabels} />}

      {planning && tab === "programme" && (orgManager || planning.plans.length > 0) && (
        <details className="rounded-[24px] border border-neutral-200 bg-neutral-0 p-4 md:p-6">
          <summary className="flex min-h-11 cursor-pointer items-center text-body font-semibold text-neutral-900">{t("year.folded")}</summary>
          <div className="mt-4 flex flex-col gap-6">
          {planning.plans.map((plan) => (
          <Panel key={plan.id} title={t("year.title", { year: plan.year, theme: plan.theme })} description={plan.objectives ?? undefined}>
            <div>
              <Badge tone={plan.status === "approved" ? "success" : "info"}>{t(plan.status === "approved" ? "year.approved" : "year.draft")}</Badge>
            </div>
            <ol className="grid gap-x-6 gap-y-3 md:grid-cols-2">
              {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => {
                const item = plan.items.find((row) => row.month === month);
                return (
                  <li key={month} className="flex flex-col gap-1 border-b border-neutral-200 pb-3">
                    <p className="text-body-sm font-semibold text-neutral-600 capitalize">{monthName(month)}</p>
                    <p className="text-body text-neutral-900">{item?.series ?? "—"}</p>
                    {item?.focus && <p className="text-body-sm text-neutral-600">{item.focus}</p>}
                  </li>
                );
              })}
            </ol>
            {orgManager && (
              <div className="grid gap-4 md:grid-cols-2">
                <details className="rounded-md border border-neutral-200 p-4">
                  <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("year.month")}</summary>
                  <div className="mt-4">
                    <ActionForm action={saveYearPlanMonth.bind(null, plan.id)} labels={formLabels} submitLabel={t("save")} connected>
                      <Select id={`ym_${plan.id}`} name="month" label={t("year.monthLabel")} defaultValue="1">
                        {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                          <option key={month} value={month}>{monthName(month)}</option>
                        ))}
                      </Select>
                      <Input id={`ys_${plan.id}`} name="series" label={t("series")} maxLength={200} />
                      <Textarea id={`yf_${plan.id}`} name="focus" rows={2} label={t("year.focus")} optionalLabel={t("optional")} maxLength={600} />
                    </ActionForm>
                  </div>
                </details>
                <details className="rounded-md border border-neutral-200 p-4">
                  <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("year.edit")}</summary>
                  <div className="mt-4">
                    <ActionForm action={updateYearPlan.bind(null, plan.id)} labels={formLabels} submitLabel={t("save")} connected>
                      <Input id={`yt_${plan.id}`} name="theme" label={t("year.theme")} defaultValue={plan.theme} maxLength={200} required />
                      <Textarea id={`yo_${plan.id}`} name="objectives" rows={3} label={t("year.objectives")} optionalLabel={t("optional")} defaultValue={plan.objectives ?? ""} maxLength={3000} />
                      <Select id={`yst_${plan.id}`} name="status" label={t("status")} defaultValue={plan.status}>
                        <option value="draft">{t("year.draft")}</option>
                        <option value="approved">{t("year.approved")}</option>
                      </Select>
                    </ActionForm>
                  </div>
                </details>
              </div>
            )}
          </Panel>
          ))}
          {orgManager && (
        <Panel title={t("year.create")}>
          <ActionForm action={createYearPlan} labels={formLabels} submitLabel={t("year.createSubmit")} connected resetOnSuccess>
            <div className="grid gap-4 md:grid-cols-4">
              <Input id="year" name="year" type="number" inputMode="numeric" min={2020} max={2100} label={t("year.year")} defaultValue={Number(today.slice(0, 4)) + (today.slice(5, 7) >= "10" ? 1 : 0)} required />
              <div className="md:col-span-3">
                <Input id="theme" name="theme" label={t("year.theme")} maxLength={200} required />
              </div>
            </div>
            <Textarea id="objectives" name="objectives" rows={3} label={t("year.objectives")} optionalLabel={t("optional")} maxLength={3000} />
          </ActionForm>
        </Panel>
      )}
          </div>
        </details>
      )}

      {tab === "preaching" && (
        <PreachingPanel part={Array.isArray(query.p) ? query.p[0] : query.p} planning={planning} drafts={drafts} canDraft={canDraft} orgManager={orgManager} manageBranches={manageBranches} branchName={branchName} people={people} staff={agenda.staff} today={today} locale={locale} formLabels={formLabels} />
      )}
    </>
  );
}
