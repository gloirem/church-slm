import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Kpi } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatDayAndMonth, formatLongDate, formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getAdminSections, sectionsForUser } from "@/modules/admin/sections";
import { loadMyWorkspace } from "@/modules/admin/my-workspace";
import { getMembersAccess } from "@/modules/members/access";
import {
  acknowledgeReport,
  addActivity,
  addAnnouncement,
  addBudgetLine,
  addMeetingItem,
  addObjective,
  addTask,
  addTaskComment,
  deleteDraftReport,
  draftReport,
  recordAttendance,
  recordOutcome,
  removeAnnouncement,
  removeBudgetLine,
  removeMember,
  reportTaskProgress,
  requestFunds,
  saveMemberDetails,
  setMember,
  setTaskStatus,
  startBudget,
  submitBudget,
  submitReport,
  toggleMeetingItem,
  transferMember,
  updateMinistry,
  updateObjective,
} from "@/modules/ministries/actions";
import {
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  APPOINTED_ROLES,
  BUDGET_RUBRICS,
  isTab,
  ITEM_KINDS,
  MEMBER_ROLES,
  OBJECTIVE_PERIODS,
  OBJECTIVE_STATUSES,
  REPORT_PERIODS,
  TASK_PRIORITIES,
  WORKSPACE_TABS,
  type MemberRole,
  type WorkspaceTab,
} from "@/modules/ministries/model";
import { departmentTools, whatsappNumber } from "@/modules/ministries/home";
import { CopyNumbers, DocumentButton } from "@/modules/ministries/home-client";
import { findPeople, loadWorkspace } from "@/modules/ministries/queries";
import { todayIn } from "@/modules/reading/model";
import { isWorshipDepartment } from "@/modules/worship/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ministries");
  return { title: t("workspace") };
}

type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

/** One ministry's workspace: dashboard, calendar and meetings, tasks, people, plan, reports and money. */
export default async function MinistryPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ id }, query, church, locale, t, formLabels] = await Promise.all([params, searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("ministries"), getFormLabels()]);
  if (!UUID_SCHEMA.safeParse(id).success) notFound();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const thisYear = Number(today.slice(0, 4));
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : thisYear;
  const tab: WorkspaceTab = isTab(query.tab) ? query.tab : "overview";
  const data = await loadWorkspace(access, id, year, tab, today);
  if (!data) return <NoAccess />;
  const workspace = tab === "overview" ? await loadMyWorkspace(church.slug) : null;
  const { ministry, board, roster, names } = data;
  const staff = board.can_manage;
  const number = (value: number) => formatNumber(Math.round(value), locale);
  const usd = (value: number) => `${number(value)}\u00a0USD`;
  const longDate = (value: string) => formatLongDate(`${value}T12:00:00Z`, locale, "UTC");
  const shortDate = (value: string) => formatDayAndMonth(value, locale);
  const nameOf = (personId: string | null) => (personId ? (names.get(personId) ?? "—") : "—");
  const current = roster.filter((row) => !row.left_on);
  const me = current.find((row) => row.is_me);
  const href = (next: WorkspaceTab, extra = "") => `/app/ministries/${id}?tab=${next}${year !== thisYear ? `&year=${year}` : ""}${extra}`;
  const branch = ministry.branch_id ? access.branches.find((row) => row.id === ministry.branch_id)?.name : t("wholeChurch");
  const searchText = typeof query.q === "string" ? query.q.slice(0, 60) : "";
  const found = tab === "members" && staff && searchText ? await findPeople(access, id, searchText) : [];
  const personOptions = (
    <>
      <option value="">—</option>
      {current.map((row) => (
        <option key={row.person_id} value={row.person_id}>{row.name}</option>
      ))}
    </>
  );
  const progressBar = (value: number) => (
    <span className="flex items-center gap-2">
      <span className="h-2 w-24 overflow-hidden rounded-full bg-neutral-100">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: "var(--chart-1)" }} />
      </span>
      <span className="text-caption tabular-nums text-neutral-700">{value}&nbsp;%</span>
    </span>
  );

  // -- First page: who, what is coming, what to open -------------------------------------------
  const overview = () => {
    const home = data.home;
    const upcoming = data.activities.filter((row) => row.status === "planned" && row.starts_on >= today).slice(0, 6);
    const events = home?.events.filter((row) => !row.past).reverse() ?? [];
    const past = home?.events.filter((row) => row.past).slice(0, 3) ?? [];
    const myTasks = data.tasks.filter((row) => me && row.assignee_person_id === me.person_id && !["done", "cancelled"].includes(row.status));
    const objectives = data.objectives.filter((row) => row.status !== "cancelled");
    const used = board.budget_usd > 0 ? Math.round(((board.paid_usd + board.committed_usd) * 100) / board.budget_usd) : null;
    const visible = new Set(sectionsForUser(getAdminSections(church), workspace?.held ?? new Set(), workspace !== null && workspace.departments.length > 0).map((section) => section.key));
    const tools = home ? departmentTools(home.code, visible) : [];
    const phones = home?.phones ?? {};
    const numbers = current.flatMap((row) => (phones[row.person_id] ? [phones[row.person_id]] : []));
    const titleOf = (title: { fr?: string; en?: string } | null) => (locale === "en" ? title?.en || title?.fr : title?.fr || title?.en) ?? "";
    // What is still missing, as things to do rather than as zeros.
    const steps = staff
      ? [
          !current.some((row) => row.role === "leader") && { key: "leader", href: href("members") },
          current.length < 2 && { key: "members", href: href("members") },
          !data.activities.length && { key: "activity", href: href("activities") },
          !home?.reports.length && { key: "report", href: `/app/ministries/service/${id}` },
        ].filter((step): step is { key: string; href: string } => Boolean(step))
      : [];
    const figures = [
      board.activities_planned > 0 && <Kpi key="activities" label={t("kpi.activities")} value={`${board.activities_done}/${board.activities_planned}`} />,
      board.tasks_open > 0 && <Kpi key="tasks" label={t("kpi.tasks")} value={number(board.tasks_open)} note={board.tasks_late ? t("kpi.late", { count: board.tasks_late }) : undefined} tone={board.tasks_late ? "bad" : "neutral"} />,
      objectives.length > 0 && <Kpi key="objectives" label={t("kpi.objectives")} value={`${board.objectives}\u00a0%`} />,
      used !== null && <Kpi key="budget" label={t("kpi.budget")} value={`${used}\u00a0%`} note={board.budget_status ? t(`budgetStatus.${board.budget_status}`) : undefined} tone={board.budget_status === "returned" || used > 100 ? "bad" : "neutral"} />,
    ].filter(Boolean);
    const card = "flex min-h-20 flex-col justify-center gap-0.5 rounded-lg border border-neutral-200 bg-neutral-0 p-4 transition hover:border-brand focus-visible:outline-2";
    return (
      <>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
          {home?.couples && (
            <li>
              <Link href="/app/ministries/couples" className="flex h-full min-h-20 flex-col justify-center gap-0.5 rounded-lg bg-brand p-4 text-white transition hover:bg-brand-hover focus-visible:outline-2">
                <span className="font-display text-body font-semibold">{t("home.tools.couples.title")}</span>
                <span className="text-body-sm opacity-90">{t("home.tools.couples.body")}</span>
              </Link>
            </li>
          )}
          {home && isWorshipDepartment(home.code) && (staff || access.can("ministries.manage")) && (
            <li>
              <Link href={`/app/ministries/worship?m=${id}`} className="flex h-full min-h-20 flex-col justify-center gap-0.5 rounded-lg bg-brand p-4 text-white transition hover:bg-brand-hover focus-visible:outline-2">
                <span className="font-display text-body font-semibold">{t("home.tools.worship.title")}</span>
                <span className="text-body-sm opacity-90">{t("home.tools.worship.body")}</span>
              </Link>
            </li>
          )}
          {home && isWorshipDepartment(home.code) && me && (
            <li>
              <Link href="/me/worship" className={`${card} h-full`}>
                <span className="font-display text-body font-semibold text-neutral-900">{t("home.tools.myWorship.title")}</span>
                <span className="text-body-sm text-neutral-600">{t("home.tools.myWorship.body")}</span>
              </Link>
            </li>
          )}
          {tools.map((tool) => (
            <li key={tool.key}>
              <Link href={tool.href} className={`${card} h-full`}>
                <span className="font-display text-body font-semibold text-neutral-900">{t(`home.tools.${tool.key}.title`)}</span>
                <span className="text-body-sm text-neutral-600">{t(`home.tools.${tool.key}.body`)}</span>
              </Link>
            </li>
          ))}
          {me && (
            <li>
              <Link href="/me/service" className={`${card} h-full`}>
                <span className="font-display text-body font-semibold text-neutral-900">{t("home.tools.service.title")}</span>
                <span className="text-body-sm text-neutral-600">{t("home.tools.service.body")}</span>
              </Link>
            </li>
          )}
        </ul>
        {figures.length > 0 && <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">{figures}</dl>}
        {steps.length > 0 && (
          <Panel title={t("home.start")}>
            <ul className="flex flex-col divide-y divide-neutral-200">
              {steps.map((step) => (
                <li key={step.key}>
                  <Link href={step.href} className="flex min-h-12 items-center justify-between gap-3 py-2 text-body text-neutral-900 underline-offset-2 hover:underline">
                    {t(`home.steps.${step.key}`)}
                    <span aria-hidden className="text-neutral-500">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <div className="grid items-start gap-6 xl:grid-cols-2 [&>*]:min-w-0">
          <Panel title={t("home.team", { count: current.length })}>
            {current.length ? (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {current.map((row) => {
                  const phone = phones[row.person_id];
                  const wa = phone ? whatsappNumber(phone) : null;
                  return (
                    <li key={row.person_id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                      <span className="min-w-0">
                        <span className="block font-medium text-neutral-900">{row.name}</span>
                        <span className="text-caption text-neutral-600">{t(`roles.${row.role as MemberRole}`)}</span>
                      </span>
                      {phone && (
                        <span className="flex items-center gap-2">
                          <a href={`tel:${phone.split(/[/,;]/)[0].replace(/[^\d+]/g, "")}`} aria-label={t("home.callName", { name: row.name })} className={buttonClasses("secondary", "min-h-10 px-3 py-1 text-body-sm")}>{t("home.call")}</a>
                          {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" aria-label={t("home.whatsappName", { name: row.name })} className={buttonClasses("secondary", "min-h-10 px-3 py-1 text-body-sm")}>WhatsApp</a>}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-body-sm text-neutral-600">{t("home.noTeam")}</p>
            )}
            <div className="flex flex-wrap gap-2">
              {staff && <Link href={href("members")} className={buttonClasses("primary", "min-h-10 px-3 py-1 text-body-sm")}>{t("home.manageTeam")}</Link>}
              {numbers.length > 1 && <CopyNumbers numbers={numbers} label={t("home.copyNumbers")} done={t("home.copied")} failed={t("home.copyFailed")} />}
            </div>
          </Panel>
          <Panel title={t("overview.upcoming")}>
            {upcoming.length + events.length > 0 ? (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {[
                  ...upcoming.map((row) => ({ id: row.id, day: row.starts_on, title: row.title, note: [t(`kinds.${row.kind}`), row.starts_at?.slice(0, 5), row.location].filter(Boolean).join(", ") })),
                  ...events.map((row) => ({ id: row.id, day: row.starts_at.slice(0, 10), title: titleOf(row.title), note: [t("home.churchEvent"), row.venue].filter(Boolean).join(", ") })),
                ]
                  .sort((a, b) => a.day.localeCompare(b.day))
                  .map((row) => (
                    <li key={row.id} className="flex items-start gap-3 py-2.5">
                      <span className="w-24 shrink-0 text-body-sm font-semibold text-neutral-900">{shortDate(row.day)}</span>
                      <span className="min-w-0">
                        <span className="block font-medium text-neutral-900">{row.title}</span>
                        <span className="text-caption text-neutral-600">{row.note}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="text-body-sm text-neutral-600">{t("overview.nothingPlanned")}</p>
            )}
            {past.length > 0 && <p className="text-caption text-neutral-600">{t("home.lastEvents", { list: past.map((row) => `${titleOf(row.title)} (${longDate(row.starts_at.slice(0, 10))})`).join(", ") })}</p>}
            <Link href={href("activities")} className={buttonClasses("secondary", "self-start")}>{t("overview.calendar")}</Link>
          </Panel>
          {home && home.documents.length > 0 && (
            <Panel title={t("home.documents")} description={t("home.documentsBody")}>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {home.documents.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 flex-1 basis-52">
                      <span className="block font-medium text-neutral-900">{row.title}</span>
                      {row.note && <span className="text-caption text-neutral-600">{row.note}</span>}
                    </span>
                    <DocumentButton id={row.id} label={t("home.download")} busy={t("home.downloading")} failed={t("home.downloadFailed")} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {home && home.reports.length > 0 && (
            <Panel title={t("home.weekly")}>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {home.reports.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0">
                      <span className="block font-medium text-neutral-900">{longDate(row.held_on)}</span>
                      <span className="text-caption text-neutral-600">{t("home.sentBy", { name: row.by })}</span>
                    </span>
                    <Badge tone={row.state === "approved" ? "success" : row.state === "returned" ? "danger" : "info"}>{t(`home.reportState.${row.state}`)}</Badge>
                  </li>
                ))}
              </ul>
              {staff && <Link href="/app/ministries/service" className={buttonClasses("secondary", "self-start")}>{t("weekReports")}</Link>}
            </Panel>
          )}
          {(staff || data.announcements.length > 0) && (
            <Panel title={t("overview.announcements")}>
              {data.announcements.length ? (
                <ul className="flex flex-col gap-3">
                  {data.announcements.map((row) => (
                    <li key={row.id} className="rounded-md border border-neutral-200 p-3">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-neutral-900">
                        {row.pinned && <Badge tone="info">{t("overview.pinned")}</Badge>}
                        {row.title}
                      </p>
                      <p className="mt-1 whitespace-pre-line text-body-sm text-neutral-700">{row.body}</p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-caption text-neutral-600">
                        <span>{[row.author_name, shortDate(row.created_at.slice(0, 10))].filter(Boolean).join(", ")}</span>
                        {staff && <ActionForm action={removeAnnouncement.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("overview.removeConfirm")} connected quiet />}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-body-sm text-neutral-600">{t("overview.noAnnouncements")}</p>
              )}
              {staff && (
                <details>
                  <summary className="cursor-pointer py-1 text-body-sm font-medium text-link">{t("overview.announce")}</summary>
                  <ActionForm action={addAnnouncement.bind(null, id)} labels={formLabels} submitLabel={t("overview.publish")} connected resetOnSuccess>
                    <Input id="an_title" name="title" label={t("fields.title")} maxLength={160} required />
                    <Textarea id="an_body" name="body" label={t("fields.message")} maxLength={2000} rows={3} required />
                    <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="pinned" className="size-4" /> {t("overview.pin")}</label>
                  </ActionForm>
                </details>
              )}
            </Panel>
          )}
          {myTasks.length > 0 && (
            <Panel title={t("overview.myTasks")}>
              <ul className="flex flex-col divide-y divide-neutral-200">
                {myTasks.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="min-w-0">
                      <span className="block font-medium text-neutral-900">{row.title}</span>
                      {row.due_on && <span className={`text-caption ${row.due_on < today ? "font-semibold text-danger-ink" : "text-neutral-600"}`}>{t("tasks.due", { date: shortDate(row.due_on) })}</span>}
                    </span>
                    {progressBar(row.progress)}
                  </li>
                ))}
              </ul>
              <Link href={href("tasks")} className={buttonClasses("secondary", "self-start")}>{t("overview.allTasks")}</Link>
            </Panel>
          )}
          {objectives.length > 0 && (
            <Panel title={t("overview.objectives", { year })}>
              <ul className="flex flex-col gap-2.5">
                {objectives.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 text-body-sm text-neutral-900">{row.title}</span>
                    {progressBar(row.progress)}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </>
    );
  };

  // -- Calendar, meetings, attendance -----------------------------------------------------------
  const activities = () => {
    const byMonth = new Map<string, typeof data.activities>();
    for (const row of data.activities) byMonth.set(row.starts_on.slice(0, 7), [...(byMonth.get(row.starts_on.slice(0, 7)) ?? []), row]);
    const monthName = (key: string) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}-01T12:00:00Z`));
    return (
      <>
        {staff && (
          <details className="group rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5">
            <summary className="cursor-pointer font-display text-body font-semibold text-link">{t("activities.add")}</summary>
            <ActionForm action={addActivity.bind(null, id)} labels={formLabels} submitLabel={t("activities.addSubmit")} connected resetOnSuccess>
              <div className="grid gap-4 md:grid-cols-3">
                <Select id="ac_kind" name="kind" label={t("fields.kind")} defaultValue="activity">
                  {ACTIVITY_KINDS.map((kind) => <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>)}
                </Select>
                <Input id="ac_title" name="title" label={t("fields.title")} maxLength={160} required className="md:col-span-2" />
                <Input id="ac_date" name="starts_on" type="date" label={t("fields.date")} defaultValue={today} required />
                <Input id="ac_time" name="starts_at" type="time" label={t("fields.time")} />
                <Input id="ac_end" name="ends_on" type="date" label={t("fields.endDate")} />
              </div>
              <Input id="ac_place" name="location" label={t("fields.place")} maxLength={160} />
              <Textarea id="ac_desc" name="description" label={t("fields.description")} maxLength={2000} rows={2} />
            </ActionForm>
          </details>
        )}
        {data.activities.length === 0 && <Notice tone="info">{t("activities.none", { year })}</Notice>}
        {[...byMonth.entries()].map(([key, rows]) => (
          <section key={key} className="flex flex-col gap-3">
            <h2 className="font-display text-h3 font-semibold text-neutral-900 first-letter:uppercase">{monthName(key)}</h2>
            {rows.map((row) => {
              const items = data.items.filter((item) => item.activity_id === row.id);
              const marks = new Map(data.attendance.filter((mark) => mark.activity_id === row.id).map((mark) => [mark.person_id, mark.present]));
              return (
                <article key={row.id} className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-neutral-0 p-4">
                  <header className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-display text-body font-semibold text-neutral-900">
                        {row.title}
                        <Badge tone={row.kind === "meeting" ? "info" : "neutral"}>{t(`kinds.${row.kind}`)}</Badge>
                      </p>
                      <p className="text-body-sm text-neutral-600">{[longDate(row.starts_on), row.starts_at?.slice(0, 5), row.location].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Badge tone={row.status === "done" ? "success" : row.status === "cancelled" ? "danger" : "neutral"}>{t(`activityStatus.${row.status}`)}</Badge>
                  </header>
                  {row.description && <p className="whitespace-pre-line text-body-sm text-neutral-700">{row.description}</p>}
                  {row.status === "done" && (row.participants !== null || row.outcome) && (
                    <p className="text-body-sm text-neutral-800">
                      {row.participants !== null && <strong>{t("activities.participants", { count: row.participants })}</strong>}
                      {row.outcome && <span className="block whitespace-pre-line">{row.outcome}</span>}
                    </p>
                  )}
                  {(row.kind === "meeting" || items.length > 0) && (
                    <div className="grid gap-3 md:grid-cols-2">
                      {ITEM_KINDS.map((kind) => {
                        const list = items.filter((item) => item.kind === kind);
                        if (!list.length && !staff) return null;
                        return (
                          <div key={kind} className="flex flex-col gap-1">
                            <h3 className="text-caption font-semibold tracking-wide text-neutral-600 uppercase">{t(`items.${kind}`)}</h3>
                            {list.length ? (
                              <ul className="flex flex-col gap-1 text-body-sm">
                                {list.map((item) => (
                                  <li key={item.id} className="flex items-start justify-between gap-2">
                                    <span className={item.done ? "text-neutral-500 line-through" : "text-neutral-900"}>
                                      {item.body}
                                      {(item.owner_person_id || item.due_on) && <span className="block text-caption text-neutral-600">{[item.owner_person_id && nameOf(item.owner_person_id), item.due_on && shortDate(item.due_on)].filter(Boolean).join(" · ")}</span>}
                                    </span>
                                    {staff && kind === "action" && <ActionForm action={toggleMeetingItem.bind(null, item.id, !item.done)} labels={formLabels} submitLabel={item.done ? t("items.reopen") : t("items.done")} variant="ghost" connected quiet />}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-caption text-neutral-500">—</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {staff && (
                    <div className="flex flex-col gap-2 border-t border-neutral-200 pt-3">
                      {row.kind === "meeting" && (
                        <details>
                          <summary className="cursor-pointer text-body-sm font-medium text-link">{t("items.add")}</summary>
                          <ActionForm action={addMeetingItem.bind(null, row.id)} labels={formLabels} submitLabel={t("items.addSubmit")} connected resetOnSuccess>
                            <div className="grid gap-4 md:grid-cols-3">
                              <Select id={`it_kind_${row.id}`} name="kind" label={t("fields.kind")} defaultValue="agenda">
                                {ITEM_KINDS.map((kind) => <option key={kind} value={kind}>{t(`items.${kind}`)}</option>)}
                              </Select>
                              <Select id={`it_owner_${row.id}`} name="owner_person_id" label={t("fields.owner")} defaultValue="">{personOptions}</Select>
                              <Input id={`it_due_${row.id}`} name="due_on" type="date" label={t("fields.due")} />
                            </div>
                            <Textarea id={`it_body_${row.id}`} name="body" label={t("fields.text")} maxLength={1000} rows={2} required />
                          </ActionForm>
                        </details>
                      )}
                      {current.length > 0 && (row.kind === "meeting" || row.status !== "planned" || row.starts_on <= today) && (
                        <details>
                          <summary className="cursor-pointer text-body-sm font-medium text-link">{t("attendance.title", { present: [...marks.values()].filter(Boolean).length, total: current.length })}</summary>
                          <ActionForm action={recordAttendance.bind(null, row.id)} labels={formLabels} submitLabel={t("attendance.save")} connected>
                            <ul className="grid gap-1.5 sm:grid-cols-2">
                              {current.map((person) => (
                                <li key={person.person_id}>
                                  <input type="hidden" name="person" value={person.person_id} />
                                  <label className="flex items-center gap-2 text-body-sm">
                                    <input type="checkbox" name="present" value={person.person_id} defaultChecked={marks.get(person.person_id) ?? false} className="size-4" />
                                    {person.name}
                                  </label>
                                </li>
                              ))}
                            </ul>
                          </ActionForm>
                        </details>
                      )}
                      <details>
                        <summary className="cursor-pointer text-body-sm font-medium text-link">{t("activities.outcome")}</summary>
                        <ActionForm action={recordOutcome.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} connected>
                          <div className="grid gap-4 md:grid-cols-2">
                            <Select id={`oc_status_${row.id}`} name="status" label={t("fields.status")} defaultValue={row.status}>
                              {ACTIVITY_STATUSES.map((status) => <option key={status} value={status}>{t(`activityStatus.${status}`)}</option>)}
                            </Select>
                            <Input id={`oc_part_${row.id}`} name="participants" inputMode="numeric" label={t("fields.participants")} defaultValue={row.participants === null ? "" : String(row.participants)} />
                          </div>
                          <Textarea id={`oc_text_${row.id}`} name="outcome" label={t("fields.outcome")} maxLength={2000} rows={2} defaultValue={row.outcome ?? ""} />
                        </ActionForm>
                      </details>
                      <DeleteRecord kind="ministry_activity" id={row.id} allowed={access.can("ministries.manage")} />
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        ))}
      </>
    );
  };

  // -- Tasks ------------------------------------------------------------------------------
  const tasks = () => {
    const title = new Map(data.tasks.map((row) => [row.id, row]));
    const columns = ["todo", "in_progress", "awaiting_approval", "done"] as const;
    return (
      <>
        {staff && (
          <details className="group rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5">
            <summary className="cursor-pointer font-display text-body font-semibold text-link">{t("tasks.add")}</summary>
            <ActionForm action={addTask.bind(null, id)} labels={formLabels} submitLabel={t("tasks.addSubmit")} connected resetOnSuccess>
              <Input id="tk_title" name="title" label={t("fields.title")} maxLength={160} required />
              <div className="grid gap-4 md:grid-cols-4">
                <Select id="tk_who" name="assignee_person_id" label={t("fields.assignee")} defaultValue="">{personOptions}</Select>
                <Input id="tk_due" name="due_on" type="date" label={t("fields.due")} />
                <Select id="tk_prio" name="priority" label={t("fields.priority")} defaultValue="normal">
                  {TASK_PRIORITIES.map((value) => <option key={value} value={value}>{t(`priority.${value}`)}</option>)}
                </Select>
                <Select id="tk_dep" name="depends_on" label={t("fields.dependsOn")} defaultValue="">
                  <option value="">—</option>
                  {data.tasks.filter((row) => !["done", "cancelled"].includes(row.status)).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
                </Select>
              </div>
              <Textarea id="tk_desc" name="description" label={t("fields.description")} maxLength={2000} rows={2} />
            </ActionForm>
          </details>
        )}
        <div className="grid gap-4 xl:grid-cols-4 [&>*]:min-w-0">
          {columns.map((column) => {
            const list = data.tasks.filter((row) => row.status === column).slice(0, column === "done" ? 15 : 100);
            return (
              <section key={column} className="flex flex-col gap-3 rounded-lg bg-neutral-100 p-3">
                <h2 className="flex items-center justify-between text-body-sm font-semibold text-neutral-800">
                  {t(`taskStatus.${column}`)} <span className="tabular-nums text-neutral-600">{data.tasks.filter((row) => row.status === column).length}</span>
                </h2>
                {list.map((row) => {
                  const blocker = row.depends_on ? title.get(row.depends_on) : undefined;
                  const mine = me && row.assignee_person_id === me.person_id;
                  const comments = data.comments.filter((comment) => comment.task_id === row.id);
                  const late = row.due_on && row.due_on < today && column !== "done";
                  return (
                    <article key={row.id} className="flex flex-col gap-2 rounded-md border border-neutral-200 bg-neutral-0 p-3">
                      <p className="flex flex-wrap items-center gap-1.5 font-medium text-neutral-900">
                        {row.title}
                        {row.priority === "high" && <Badge tone="danger">{t("priority.high")}</Badge>}
                      </p>
                      <p className="text-caption text-neutral-600">
                        {nameOf(row.assignee_person_id)}
                        {row.due_on && <span className={late ? "font-semibold text-danger-ink" : ""}> · {t("tasks.due", { date: shortDate(row.due_on) })}</span>}
                      </p>
                      {blocker && blocker.status !== "done" && <p className="text-caption text-warning-ink">{t("tasks.waitsFor", { title: blocker.title })}</p>}
                      {column !== "done" && progressBar(row.progress)}
                      {row.description && <p className="line-clamp-3 text-body-sm text-neutral-700">{row.description}</p>}
                      {mine && column !== "done" && (
                        <ActionForm action={reportTaskProgress.bind(null, row.id)} labels={formLabels} submitLabel={t("tasks.report")} variant="secondary" connected>
                          <Input id={`tp_${row.id}`} name="progress" type="number" min={0} max={100} step={10} label={t("fields.progress")} defaultValue={String(row.progress)} />
                          <label className="flex items-center gap-2 text-body-sm"><input type="checkbox" name="ask" className="size-4" /> {t("tasks.askApproval")}</label>
                        </ActionForm>
                      )}
                      {staff && column !== "done" && (
                        <div className="flex flex-wrap gap-1">
                          {(!blocker || blocker.status === "done") && <ActionForm action={setTaskStatus.bind(null, row.id, "done")} labels={formLabels} submitLabel={t("tasks.approve")} variant="secondary" connected quiet />}
                          {column === "awaiting_approval" && <ActionForm action={setTaskStatus.bind(null, row.id, "in_progress")} labels={formLabels} submitLabel={t("tasks.sendBack")} variant="ghost" connected quiet />}
                          <ActionForm action={setTaskStatus.bind(null, row.id, "cancelled")} labels={formLabels} submitLabel={t("tasks.cancel")} variant="ghost" confirm={t("tasks.cancelConfirm")} connected quiet />
                        </div>
                      )}
                      <details>
                        <summary className="cursor-pointer text-caption font-medium text-link">{t("tasks.comments", { count: comments.length })}</summary>
                        <ul className="mt-2 flex flex-col gap-2">
                          {comments.map((comment) => (
                            <li key={comment.id} className="text-body-sm">
                              <span className="block text-caption text-neutral-600">{comment.author_name} · {shortDate(comment.created_at.slice(0, 10))}</span>
                              <span className="whitespace-pre-line text-neutral-800">{comment.body}</span>
                              {comment.link && <a href={comment.link} rel="noopener noreferrer" target="_blank" className="block truncate text-caption text-link underline">{comment.link}</a>}
                            </li>
                          ))}
                        </ul>
                        <ActionForm action={addTaskComment.bind(null, row.id)} labels={formLabels} submitLabel={t("tasks.comment")} variant="secondary" connected resetOnSuccess>
                          <Textarea id={`cm_${row.id}`} name="body" label={t("fields.comment")} maxLength={1000} rows={2} required />
                          <Input id={`cl_${row.id}`} name="link" type="url" label={t("fields.link")} maxLength={500} placeholder="https://" />
                        </ActionForm>
                      </details>
                    </article>
                  );
                })}
              </section>
            );
          })}
        </div>
      </>
    );
  };

  // -- People ----------------------------------------------------------------------------
  const members = () => {
    const roleChoices = MEMBER_ROLES.filter((role) => board.can_appoint || !APPOINTED_ROLES.includes(role));
    const former = roster.filter((row) => row.left_on);
    return (
      <>
        <Panel title={t("members.current", { count: current.length })}>
          {current.length === 0 ? (
            <p className="text-body-sm text-neutral-600">{t("members.none")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-neutral-200">
              {current.map((row) => {
                const canEditRole = staff && (board.can_appoint || !APPOINTED_ROLES.includes(row.role as (typeof MEMBER_ROLES)[number]));
                return (
                  <li key={row.person_id} className="flex flex-col gap-2 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0">
                        <span className="font-medium text-neutral-900">{row.name}</span>
                        {row.is_me && <span className="text-caption text-neutral-600"> · {t("members.you")}</span>}
                        <span className="block text-caption text-neutral-600">{t("members.since", { date: longDate(row.joined_on) })}</span>
                      </p>
                      <Badge tone={APPOINTED_ROLES.includes(row.role as (typeof MEMBER_ROLES)[number]) ? "info" : "neutral"}>{t(`roles.${row.role}`)}</Badge>
                    </div>
                    {(row.skills || row.availability) && (
                      <p className="text-body-sm text-neutral-700">
                        {row.skills && <span className="block">{t("members.skills")}&nbsp;: {row.skills}</span>}
                        {row.availability && <span className="block">{t("members.availability")}&nbsp;: {row.availability}</span>}
                      </p>
                    )}
                    {(staff || row.is_me) && (
                      <details>
                        <summary className="cursor-pointer text-caption font-medium text-link">{t("members.manage")}</summary>
                        <div className="mt-2 grid gap-4 lg:grid-cols-2">
                          <ActionForm action={saveMemberDetails.bind(null, id, row.person_id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                            <Input id={`sk_${row.person_id}`} name="skills" label={t("members.skills")} maxLength={300} defaultValue={row.skills ?? ""} />
                            <Input id={`av_${row.person_id}`} name="availability" label={t("members.availability")} maxLength={300} defaultValue={row.availability ?? ""} />
                          </ActionForm>
                          <div className="flex flex-col gap-4">
                            {canEditRole && (
                              <ActionForm action={setMember.bind(null, id)} labels={formLabels} submitLabel={t("members.changeRole")} variant="secondary" connected>
                                <input type="hidden" name="person_id" value={row.person_id} />
                                <Select id={`rl_${row.person_id}`} name="role" label={t("fields.role")} defaultValue={row.role}>
                                  {roleChoices.map((role) => <option key={role} value={role}>{t(`roles.${role}`)}</option>)}
                                </Select>
                              </ActionForm>
                            )}
                            {board.can_appoint && data.otherMinistries.length > 0 && !APPOINTED_ROLES.includes(row.role as (typeof MEMBER_ROLES)[number]) && (
                              <ActionForm action={transferMember.bind(null, id, row.person_id)} labels={formLabels} submitLabel={t("members.transfer")} variant="secondary" connected>
                                <Select id={`tr_${row.person_id}`} name="to" label={t("members.transferTo")} defaultValue="" required>
                                  <option value="" disabled>—</option>
                                  {data.otherMinistries.map((other) => <option key={other.id} value={other.id}>{other.name}</option>)}
                                </Select>
                              </ActionForm>
                            )}
                            {(canEditRole || row.is_me) && (
                              <ActionForm action={removeMember.bind(null, id, row.person_id)} labels={formLabels} submitLabel={row.is_me ? t("members.leave") : t("members.remove")} variant="ghost" confirm={t("members.removeConfirm")} connected>
                                <Input id={`lv_${row.person_id}`} name="reason" label={t("members.reason")} maxLength={200} />
                              </ActionForm>
                            )}
                          </div>
                        </div>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        {staff && (
          <Panel title={t("members.enrol")} description={board.can_appoint ? t("members.enrolBodyAppoint") : t("members.enrolBody")}>
            <form method="get" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="tab" value="members" />
              {year !== thisYear && <input type="hidden" name="year" value={year} />}
              <div className="min-w-60 flex-1">
                <Input id="q" name="q" label={t("members.search")} defaultValue={searchText} minLength={2} maxLength={60} autoComplete="off" />
              </div>
              <button type="submit" className={buttonClasses("secondary")}>{t("members.find")}</button>
            </form>
            {searchText && found.length === 0 && <p className="text-body-sm text-neutral-600">{t("members.noneFound")}</p>}
            <ul className="flex flex-col divide-y divide-neutral-200">
              {found.filter((person) => !current.some((row) => row.person_id === person.id)).map((person) => (
                <li key={person.id} className="flex flex-wrap items-end justify-between gap-3 py-3">
                  <span className="font-medium text-neutral-900">
                    {person.name}
                    {person.number && <span className="block text-caption font-normal text-neutral-600">{person.number}</span>}
                  </span>
                  <ActionForm action={setMember.bind(null, id)} labels={formLabels} submitLabel={t("members.add")} variant="secondary" connected>
                    <input type="hidden" name="person_id" value={person.id} />
                    <Select id={`en_${person.id}`} name="role" label={t("fields.role")} defaultValue="member">
                      {roleChoices.map((role) => <option key={role} value={role}>{t(`roles.${role}`)}</option>)}
                    </Select>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {former.length > 0 && (
          <Panel title={t("members.history")} description={t("members.historyBody")}>
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {former.map((row, index) => (
                <li key={`${row.person_id}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="text-neutral-900">{row.name} · {t(`roles.${row.role}`)}</span>
                  <span className="text-neutral-600">{shortDate(row.joined_on)} – {row.left_on && shortDate(row.left_on)}{row.left_reason ? ` · ${row.left_reason}` : ""}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {board.can_appoint && (
          <Panel title={t("settings.title")}>
            <ActionForm action={updateMinistry.bind(null, id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
              <div className="grid gap-4 md:grid-cols-2">
                <Input id="st_name" name="name" label={t("create.name")} maxLength={120} defaultValue={ministry.name} required />
                <Select id="st_status" name="status" label={t("fields.status")} defaultValue={ministry.status}>
                  <option value="active">{t("settings.active")}</option>
                  <option value="archived">{t("inactive")}</option>
                </Select>
              </div>
              <Input id="st_meeting" name="meeting_time" label={t("meetingTime")} helper={t("meetingTimeHelper")} maxLength={120} defaultValue={ministry.meeting_time ?? ""} />
              <Textarea id="st_purpose" name="purpose" label={t("create.purpose")} maxLength={1000} rows={2} defaultValue={ministry.purpose ?? ""} />
            </ActionForm>
          </Panel>
        )}
      </>
    );
  };

  // -- Plan -------------------------------------------------------------------------------
  const plan = () => {
    const periodLabel = (period: string) => (period === "year" ? t("periods.year") : period.startsWith("q") ? t("periods.quarter", { n: period.slice(1) }) : new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, Number(period.slice(1)) - 1, 1))));
    return (
      <>
        <Panel title={t("plan.church", { year })} description={t("plan.churchBody")}>
          {data.yearPlan ? (
            <div className="flex flex-col gap-1">
              <p className="font-display text-h3 font-semibold text-neutral-900">{data.yearPlan.theme}</p>
              {data.yearPlan.objectives && <p className="whitespace-pre-line text-body-sm text-neutral-700">{data.yearPlan.objectives}</p>}
            </div>
          ) : (
            <p className="text-body-sm text-neutral-600">{t("plan.noChurchPlan")}</p>
          )}
        </Panel>
        <Panel title={t("plan.objectives", { year })}>
          {data.objectives.length === 0 && <p className="text-body-sm text-neutral-600">{t("plan.none")}</p>}
          <ul className="flex flex-col divide-y divide-neutral-200">
            {data.objectives.map((row) => (
              <li key={row.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="min-w-0">
                    <span className="font-medium text-neutral-900">{row.title}</span>
                    <span className="block text-caption text-neutral-600 first-letter:uppercase">{[periodLabel(row.period), row.owner_person_id && nameOf(row.owner_person_id)].filter(Boolean).join(" · ")}</span>
                  </p>
                  <span className="flex items-center gap-2">
                    {<Badge tone={row.status === "achieved" ? "success" : row.status === "not_achieved" ? "danger" : "neutral"}>{t(`objectiveStatus.${row.status}`)}</Badge>}
                    {progressBar(row.progress)}
                  </span>
                </div>
                {row.expected_outcome && <p className="text-body-sm text-neutral-700">{t("plan.expected")}&nbsp;: {row.expected_outcome}</p>}
                {staff && (
                  <details>
                    <summary className="cursor-pointer text-caption font-medium text-link">{t("plan.update")}</summary>
                    <ActionForm action={updateObjective.bind(null, row.id)} labels={formLabels} submitLabel={t("save")} variant="secondary" connected>
                      <div className="grid gap-4 md:grid-cols-2">
                        <Input id={`op_${row.id}`} name="progress" type="number" min={0} max={100} step={5} label={t("fields.progress")} defaultValue={String(row.progress)} />
                        <Select id={`os_${row.id}`} name="status" label={t("fields.status")} defaultValue={row.status}>
                          {OBJECTIVE_STATUSES.map((status) => <option key={status} value={status}>{t(`objectiveStatus.${status}`)}</option>)}
                        </Select>
                      </div>
                    </ActionForm>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {staff && (
            <details>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("plan.add")}</summary>
              <ActionForm action={addObjective.bind(null, id)} labels={formLabels} submitLabel={t("plan.addSubmit")} connected resetOnSuccess>
                <input type="hidden" name="year" value={year} />
                <Input id="ob_title" name="title" label={t("fields.title")} maxLength={200} required />
                <div className="grid gap-4 md:grid-cols-2">
                  <Select id="ob_period" name="period" label={t("fields.period")} defaultValue="year">
                    {OBJECTIVE_PERIODS.map((period) => <option key={period} value={period}>{periodLabel(period)}</option>)}
                  </Select>
                  <Select id="ob_owner" name="owner_person_id" label={t("fields.owner")} defaultValue="">{personOptions}</Select>
                </div>
                <Textarea id="ob_outcome" name="expected_outcome" label={t("plan.expected")} maxLength={600} rows={2} />
              </ActionForm>
            </details>
          )}
        </Panel>
      </>
    );
  };

  // -- Reports ----------------------------------------------------------------------------
  const reports = () => {
    const periodName = (kind: string, start: string) =>
      kind === "month"
        ? new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${start}T12:00:00Z`))
        : kind === "year"
          ? start.slice(0, 4)
          : kind === "quarter"
            ? t("periods.quarterOf", { n: Math.floor(Number(start.slice(5, 7)) / 3) + 1, year: start.slice(0, 4) })
            : t("periods.weekOf", { date: shortDate(start) });
    const canAck = access.can("ministries.manage");
    return (
      <>
        {staff && (
          <details className="group rounded-lg border border-neutral-200 bg-neutral-0 p-4 open:flex open:flex-col open:gap-4 md:p-5">
            <summary className="cursor-pointer font-display text-body font-semibold text-link">{t("reports.write")}</summary>
              <p className="text-body-sm text-neutral-600">{t("reports.writeBody")}</p>
            <ActionForm action={draftReport.bind(null, id)} labels={formLabels} submitLabel={t("reports.saveDraft")} connected resetOnSuccess>
              <div className="grid gap-4 md:grid-cols-4">
                <Select id="rp_kind" name="period_kind" label={t("fields.period")} defaultValue="month">
                  {REPORT_PERIODS.map((kind) => <option key={kind} value={kind}>{t(`reportKinds.${kind}`)}</option>)}
                </Select>
                <Input id="rp_day" name="day" type="date" label={t("reports.dayIn")} defaultValue={today} required />
                <Input id="rp_part" name="participation" inputMode="numeric" label={t("fields.participants")} />
                <Input id="rp_spent" name="expenditure_usd" inputMode="decimal" label={t("reports.spent")} />
              </div>
              <Textarea id="rp_act" name="activities" label={t("reports.activities")} maxLength={3000} rows={3} />
              <div className="grid gap-4 md:grid-cols-2">
                <Textarea id="rp_ach" name="achievements" label={t("reports.achievements")} maxLength={3000} rows={3} />
                <Textarea id="rp_cha" name="challenges" label={t("reports.challenges")} maxLength={3000} rows={3} />
              </div>
              <Textarea id="rp_rec" name="recommendations" label={t("reports.recommendations")} maxLength={3000} rows={2} />
            </ActionForm>
          </details>
        )}
        {data.reports.length === 0 && <Notice tone="info">{t("reports.none")}</Notice>}
        {data.reports.map((row) => (
          <article key={row.id} className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-neutral-0 p-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-body font-semibold text-neutral-900 first-letter:uppercase">{t(`reportKinds.${row.period_kind}`)} · {periodName(row.period_kind, row.period_start)}</h2>
              <Badge tone={row.status === "acknowledged" ? "success" : row.status === "submitted" ? "info" : "neutral"}>{t(`reportStatus.${row.status}`)}</Badge>
            </header>
            <dl className="grid gap-3 text-body-sm md:grid-cols-2">
              {(
                [
                  ["activities", row.activities],
                  ["achievements", row.achievements],
                  ["challenges", row.challenges],
                  ["recommendations", row.recommendations],
                ] as const
              ).map(([key, value]) =>
                value ? (
                  <div key={key}>
                    <dt className="text-caption font-semibold tracking-wide text-neutral-600 uppercase">{t(`reports.${key}`)}</dt>
                    <dd className="whitespace-pre-line text-neutral-800">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            {(row.participation !== null || row.expenditure_usd !== null) && (
              <p className="text-body-sm text-neutral-700">
                {[row.participation !== null && t("activities.participants", { count: row.participation }), row.expenditure_usd !== null && `${t("reports.spent")}\u00a0: ${usd(Number(row.expenditure_usd))}`].filter(Boolean).join(" · ")}
              </p>
            )}
            {row.feedback && <Notice tone="success">{row.feedback}</Notice>}
            {staff && row.status === "draft" && (
              <div className="flex flex-wrap gap-2">
                <ActionForm action={submitReport.bind(null, row.id)} labels={formLabels} submitLabel={t("reports.submit")} confirm={t("reports.submitConfirm")} connected quiet />
                <ActionForm action={deleteDraftReport.bind(null, row.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" confirm={t("reports.deleteConfirm")} connected quiet />
              </div>
            )}
            {canAck && row.status === "submitted" && (
              <ActionForm action={acknowledgeReport.bind(null, row.id)} labels={formLabels} submitLabel={t("reports.acknowledge")} variant="secondary" connected>
                <Textarea id={`fb_${row.id}`} name="feedback" label={t("reports.feedback")} maxLength={1000} rows={2} />
              </ActionForm>
            )}
          </article>
        ))}
      </>
    );
  };

  // -- Budget and money -------------------------------------------------------------------------
  const budget = () => {
    const total = data.lines.reduce((sum, line) => sum + Number(line.amount_usd), 0);
    const editable = staff && data.budget && ["draft", "returned"].includes(data.budget.status);
    const used = board.budget_approved && total > 0 ? Math.round(((board.paid_usd + board.committed_usd) * 100) / total) : null;
    return (
      <>
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">
          <Kpi label={t("budget.planned")} value={usd(total)} note={data.budget ? t(`budgetStatus.${data.budget.status}`) : t("budget.none")} tone={data.budget?.status === "approved" ? "good" : data.budget?.status === "returned" ? "bad" : "neutral"} />
          <Kpi label={t("budget.paid")} value={usd(board.paid_usd)} />
          <Kpi label={t("budget.committed")} value={usd(board.committed_usd)} />
          <Kpi label={t("budget.left")} value={board.budget_approved ? usd(total - board.paid_usd - board.committed_usd) : null} note={used === null ? undefined : `${used}\u00a0%`} tone={used !== null && used > 100 ? "bad" : "neutral"} />
        </dl>
        <Panel title={t("budget.title", { year })} description={t("budget.body")}>
          {data.budget?.status === "returned" && <Notice tone="error">{t("budget.returned", { name: data.budget.decided_by_name ?? "—", note: data.budget.decision_note ?? "" })}</Notice>}
          {data.budget?.status === "approved" && <Notice tone="success">{t("budget.approved", { name: data.budget.decided_by_name ?? "—", date: data.budget.decided_at ? shortDate(data.budget.decided_at.slice(0, 10)) : "" })}</Notice>}
          {data.budget?.status === "submitted" && <Notice tone="pending">{t("budget.waiting")}</Notice>}
          {!data.budget ? (
            staff ? (
              <ActionForm action={startBudget.bind(null, id, year)} labels={formLabels} submitLabel={t("budget.start", { year })} connected>
                <p className="text-body-sm text-neutral-700">{t("budget.startBody")}</p>
              </ActionForm>
            ) : (
              <p className="text-body-sm text-neutral-600">{t("budget.none")}</p>
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-body-sm tabular-nums">
                <thead>
                  <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                    <th className="py-2 pr-3 font-medium">{t("budget.line")}</th>
                    <th className="px-3 py-2 font-medium">{t("budget.rubric")}</th>
                    <th className="py-2 pl-3 text-right font-medium">USD</th>
                    {editable && <th />}
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map((line) => (
                    <tr key={line.id} className="border-b border-neutral-200">
                      <td className="py-2 pr-3 text-neutral-900">{line.label}</td>
                      <td className="px-3 py-2 text-neutral-700">{t(`rubrics.${line.rubric}`)}</td>
                      <td className="py-2 pl-3 text-right">{number(Number(line.amount_usd))}</td>
                      {editable && <td className="pl-2 text-right"><ActionForm action={removeBudgetLine.bind(null, line.id)} labels={formLabels} submitLabel={t("remove")} variant="ghost" connected quiet /></td>}
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-2 pr-3" colSpan={2}>{t("budget.total")}</td>
                    <td className="py-2 pl-3 text-right">{number(total)}</td>
                    {editable && <td />}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {editable && data.budget && (
            <>
              <ActionForm action={addBudgetLine.bind(null, data.budget.id)} labels={formLabels} submitLabel={t("budget.addLine")} variant="secondary" connected resetOnSuccess>
                <div className="grid gap-4 md:grid-cols-4">
                  <Input id="bl_label" name="label" label={t("budget.line")} maxLength={160} required className="md:col-span-2" />
                  <Select id="bl_rubric" name="rubric" label={t("budget.rubric")} defaultValue="prog">
                    {BUDGET_RUBRICS.map((rubric) => <option key={rubric} value={rubric}>{t(`rubrics.${rubric}`)}</option>)}
                  </Select>
                  <Input id="bl_amount" name="amount_usd" inputMode="decimal" label={t("budget.amountUsd")} required />
                </div>
              </ActionForm>
              {data.lines.length > 0 && <ActionForm action={submitBudget.bind(null, data.budget.id)} labels={formLabels} submitLabel={t("budget.submit")} confirm={t("budget.submitConfirm")} connected quiet />}
            </>
          )}
        </Panel>
        <Panel title={t("money.title")} description={t("money.body")}>
          {board.requests.length > 0 ? (
            <ul className="flex flex-col divide-y divide-neutral-200 text-body-sm">
              {board.requests.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0">
                    <span className="block font-medium text-neutral-900">{row.subject}</span>
                    <span className="text-caption text-neutral-600">{[row.reference, shortDate(row.created_at.slice(0, 10))].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex items-center gap-2 tabular-nums">
                    {number(Number(row.amount))}&nbsp;{row.currency}
                    <Badge tone={row.status === "paid" ? "success" : row.status === "rejected" || row.status === "cancelled" ? "danger" : "info"}>{t.has(`requestStatus.${row.status}`) ? t(`requestStatus.${row.status}`) : row.status}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-neutral-600">{t("money.none")}</p>
          )}
          {board.can_request && (
            <details open={board.requests.length === 0 && board.budget_approved}>
              <summary className="cursor-pointer text-body-sm font-medium text-link">{t("money.ask")}</summary>
              {!board.budget_approved && <Notice tone="info">{t("money.noApprovedBudget")}</Notice>}
              <ActionForm action={requestFunds.bind(null, id)} labels={formLabels} submitLabel={t("money.send")} confirm={t("money.sendConfirm")} connected resetOnSuccess>
                <div className="grid gap-4 md:grid-cols-4">
                  <Input id="rq_subject" name="subject" label={t("money.subject")} maxLength={120} required className="md:col-span-2" />
                  <Select id="rq_rubric" name="rubric" label={t("budget.rubric")} defaultValue="prog">
                    {BUDGET_RUBRICS.map((rubric) => <option key={rubric} value={rubric}>{t(`rubrics.${rubric}`)}</option>)}
                  </Select>
                  <Input id="rq_due" name="due_on" type="date" label={t("fields.due")} />
                  <Input id="rq_amount" name="amount" inputMode="decimal" label={t("money.amount")} required />
                  <Select id="rq_cur" name="currency" label={t("money.currency")} defaultValue="USD">
                    <option value="USD">USD</option>
                    <option value="CDF">CDF</option>
                  </Select>
                  <Input id="rq_benef" name="beneficiary" label={t("money.beneficiary")} maxLength={160} className="md:col-span-2" />
                </div>
                <Textarea id="rq_just" name="justification" label={t("money.justification")} minLength={10} maxLength={2000} rows={3} required />
              </ActionForm>
            </details>
          )}
        </Panel>
      </>
    );
  };

  const sections: Record<WorkspaceTab, () => React.ReactNode> = { overview, activities, tasks, members, plan, reports, budget };
  return (
    <>
      <PageHeader title={ministry.name} description={[t(`kinds.${ministry.kind}`), branch, ministry.meeting_time, ministry.purpose].filter(Boolean).join(" · ")} />
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/app/ministries" className="text-body-sm text-link underline-offset-2 hover:underline">← {t("back")}</Link>
        {board.my_roles.map((role) => <Badge key={role} tone="info">{t(`roles.${role}`)}</Badge>)}
        {ministry.status !== "active" && <Badge tone="warning">{t("inactive")}</Badge>}
        {board.tasks_awaiting > 0 && staff && <Badge tone="warning">{t("tasks.awaiting", { count: board.tasks_awaiting })}</Badge>}
      </div>
      <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
        {WORKSPACE_TABS.map((value) => (
          <Link key={value} href={href(value)} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-brand text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {t(`tabs.${value}`)}
          </Link>
        ))}
      </nav>
      {(tab === "activities" || tab === "plan" || tab === "budget") && (
        <nav aria-label={t("yearLabel")} className="flex flex-wrap gap-2">
          {[thisYear - 1, thisYear, thisYear + 1].map((value) => (
            <Link key={value} href={`/app/ministries/${id}?tab=${tab}&year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
              {value}
            </Link>
          ))}
        </nav>
      )}
      {sections[tab]()}
      {tab === "overview" && <DeleteRecord kind="ministry" id={id} allowed={access.can("ministries.manage")} redirectTo="/app/ministries" />}
    </>
  );
}
