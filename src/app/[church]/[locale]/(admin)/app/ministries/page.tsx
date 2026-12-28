import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { HBars, Kpi } from "@/components/ui/charts";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { createDefaultMinistries, createMinistry } from "@/modules/ministries/actions";
import { budgetUse, reportingCompliance } from "@/modules/ministries/model";
import { loadMinistries } from "@/modules/ministries/queries";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ministries");
  return { title: t("title") };
}

/** Ministries and departments: the ones the reader serves in, and the headquarters view for overseers. */
export default async function MinistriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("ministries"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const thisYear = Number(todayIn(church.timeZone).slice(0, 4));
  const asked = Number(typeof query.year === "string" ? query.year : "");
  const year = Number.isInteger(asked) && asked >= 2020 && asked <= 2100 ? asked : thisYear;
  const data = await loadMinistries(access, year);
  if (!data) return <NoAccess />;
  const { registry, mine, overview, assistants } = data;
  const canManage = access.can("ministries.manage");
  const manageBranches = access.branchesFor("ministries.manage");
  const churchWide = canManage && manageBranches.length === access.branches.length;
  const branchName = new Map(access.branches.map((branch) => [branch.id, branch.name]));
  const number = (value: number) => formatNumber(Math.round(value), locale);
  const usd = (value: number) => `${number(value)}\u00a0USD`;
  const pct = (value: number | null) => (value === null ? "—" : `${value}\u00a0%`);
  const serving = new Map(mine.map((row) => [row.id, row.roles]));
  const followed = new Map(overview.map((row) => [row.id, row]));
  // Your own departments first, then the others by name.
  const directory = [...registry].sort((a, b) => Number(serving.has(b.id)) - Number(serving.has(a.id)));
  const open = new Set([...mine.map((row) => row.id), ...overview.map((row) => row.id)]);

  const sum = (field: keyof (typeof overview)[number]) => overview.reduce((total, row) => total + Number(row[field] ?? 0), 0);
  const done = sum("activities_done");
  const planned = sum("activities_planned");
  const compliance = reportingCompliance({ reports_due: sum("reports_due"), reports_submitted: sum("reports_submitted") });
  const use = budgetUse({ budget_usd: sum("budget_usd"), paid_usd: sum("paid_usd"), committed_usd: sum("committed_usd") });
  const waiting = sum("reports_waiting");

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} actions={<Link href="/app/ministries/service" className={buttonClasses("primary")}>{t("weekReports")}</Link>} />

      {registry.length === 0 ? (
        <EmptyState title={t("empty")} description={canManage ? t("emptyManage") : t("emptyMember")} />
      ) : (
        <section aria-labelledby="directory" className="flex flex-col gap-3">
          <div>
            <h2 id="directory" className="font-display text-h3 font-semibold text-neutral-900">{t("hq.directory")}</h2>
            <p className="text-body-sm text-neutral-600">{open.size ? t("hq.directoryBody") : t("joinHint")}</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
            {directory.map((row) => {
              const figures = followed.get(row.id);
              const roles = serving.get(row.id);
              const inside = (
                <>
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-body font-semibold text-neutral-900">{row.name}</span>
                    {roles ? <Badge tone="info">{roles.map((role) => t(`roles.${role}`)).join(", ")}</Badge> : row.status !== "active" && <Badge tone="warning">{t("inactive")}</Badge>}
                  </span>
                  {figures && <span className="text-body-sm text-neutral-600">{[figures.leader, t("hq.count", { count: figures.members + figures.volunteers })].filter(Boolean).join(", ")}</span>}
                  {row.branch_id && <span className="text-caption text-neutral-600">{branchName.get(row.branch_id)}</span>}
                  {assistants.has(row.id) && <span className="text-body-sm text-neutral-600">{t("assistantIs", { name: assistants.get(row.id)! })}</span>}
                  {row.meeting_time && <span className="text-body-sm text-neutral-600">{row.meeting_time}</span>}
                  {row.purpose && <span className="line-clamp-2 text-body-sm text-neutral-700">{row.purpose}</span>}
                </>
              );
              const card = "flex h-full min-h-20 flex-col justify-center gap-1 rounded-lg border border-neutral-200 bg-neutral-0 p-4";
              return (
                <li key={row.id}>
                  {open.has(row.id) ? <Link href={`/app/ministries/${row.id}`} className={`${card} transition hover:border-brand focus-visible:outline-2`}>{inside}</Link> : <div className={card}>{inside}</div>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {overview.length > 0 && (
        <details open={query.year !== undefined} className="flex flex-col gap-6 open:[&>*+*]:mt-6">
          <summary className="cursor-pointer font-display text-h3 font-semibold text-neutral-900">{t("hq.follow", { year })}</summary>
          <nav aria-label={t("yearLabel")} className="flex flex-wrap items-center gap-2">
            {[thisYear - 1, thisYear, thisYear + 1].map((value) => (
              <Link key={value} href={`/app/ministries?year=${value}`} aria-current={value === year ? "page" : undefined} className={buttonClasses(value === year ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
                {value}
              </Link>
            ))}
          </nav>
          <dl className="grid grid-cols-2 gap-3 xl:grid-cols-5 [&>*]:min-w-0">
            <Kpi label={t("hq.ministries")} value={number(overview.length)} />
            <Kpi label={t("hq.people")} value={number(sum("members"))} note={t("hq.volunteers", { count: sum("volunteers") })} />
            <Kpi label={t("hq.activities")} value={`${number(done)}/${number(planned)}`} note={pct(planned > 0 ? Math.round((done * 100) / planned) : null)} tone={planned > 0 && done / planned < 0.6 ? "warn" : "good"} />
            <Kpi label={t("hq.reports")} value={pct(compliance)} note={waiting ? t("hq.waiting", { count: waiting }) : undefined} tone={waiting ? "warn" : "neutral"} />
            <Kpi label={t("hq.budget")} value={pct(use)} note={use === null ? undefined : `${usd(sum("paid_usd") + sum("committed_usd"))} / ${usd(sum("budget_usd"))}`} tone={use !== null && use > 100 ? "bad" : "neutral"} />
          </dl>
          <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            <Panel title={t("hq.participation")} description={t("hq.participationBody")}>
              <HBars rows={[...overview].sort((a, b) => b.participation - a.participation).slice(0, 10).map((row) => ({ label: row.name, value: row.participation, hint: t("hq.done", { count: row.activities_done }) }))} format={number} />
            </Panel>
            <Panel title={t("hq.budgetUse")} description={t("hq.budgetUseBody")}>
              {overview.some((row) => row.budget_usd > 0) ? (
                <HBars rows={overview.filter((row) => row.budget_usd > 0).sort((a, b) => b.budget_usd - a.budget_usd).slice(0, 10).map((row) => ({ label: row.name, value: row.paid_usd + row.committed_usd, of: row.budget_usd, hint: pct(budgetUse(row)) }))} format={usd} />
              ) : (
                <p className="text-body-sm text-neutral-600">{t("hq.noBudget")}</p>
              )}
            </Panel>
          </div>
          <Panel title={t("hq.table")}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-body-sm tabular-nums">
                <thead>
                  <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                    <th className="py-2 pr-3 font-medium">{t("hq.name")}</th>
                    <th className="px-3 py-2 font-medium">{t("roles.leader")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("hq.peopleShort")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("hq.activitiesShort")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("hq.objectives")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("hq.late")}</th>
                    <th className="px-3 py-2 text-right font-medium">{t("hq.reportsShort")}</th>
                    <th className="py-2 pl-3 text-right font-medium">{t("hq.budgetShort")}</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.map((row) => {
                    const used = budgetUse(row);
                    return (
                      <tr key={row.id} className="border-b border-neutral-200 last:border-0">
                        <td className="py-2.5 pr-3">
                          <Link href={`/app/ministries/${row.id}`} className="font-medium text-neutral-900 underline-offset-2 hover:underline">{row.name}</Link>
                          {row.branch_id && <span className="block text-caption text-neutral-600">{branchName.get(row.branch_id) ?? ""}</span>}
                        </td>
                        <td className="px-3 py-2.5">{row.leader ?? <Badge tone="warning">{t("hq.noLeader")}</Badge>}</td>
                        <td className="px-3 py-2.5 text-right">{row.members}{row.volunteers > 0 && <span className="text-neutral-600"> +{row.volunteers}</span>}</td>
                        <td className="px-3 py-2.5 text-right">{row.activities_done}/{row.activities_planned}</td>
                        <td className="px-3 py-2.5 text-right">{row.objectives_count ? pct(row.objectives) : "—"}</td>
                        <td className={`px-3 py-2.5 text-right ${row.tasks_late ? "font-semibold text-danger-ink" : ""}`}>{row.tasks_late || "—"}</td>
                        <td className="px-3 py-2.5 text-right">
                          {row.reports_submitted}/{row.reports_due}
                          {row.reports_waiting > 0 && <span className="ml-1"><Badge tone="warning">{t("hq.toRead", { count: row.reports_waiting })}</Badge></span>}
                        </td>
                        <td className={`py-2.5 pl-3 text-right ${used !== null && used > 100 ? "font-semibold text-danger-ink" : ""}`}>
                          {row.budget_status === "approved" ? pct(used) : row.budget_status ? <Badge tone={row.budget_status === "returned" ? "danger" : "neutral"}>{t(`budgetStatus.${row.budget_status}`)}</Badge> : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </details>
      )}

      {canManage && (
        <Panel title={t("create.title")} description={t("create.body")}>
          {registry.length === 0 && churchWide && (
            <ActionForm action={createDefaultMinistries} labels={formLabels} submitLabel={t("create.defaults")} variant="secondary" connected>
              <p className="text-body-sm text-neutral-700">{t("create.defaultsBody")}</p>
            </ActionForm>
          )}
          <ActionForm action={createMinistry} labels={formLabels} submitLabel={t("create.submit")} connected resetOnSuccess>
            <div className="grid gap-4 md:grid-cols-3">
              <Input id="m_name" name="name" label={t("create.name")} maxLength={120} required />
              <Select id="m_kind" name="kind" label={t("create.kind")} defaultValue="ministry">
                <option value="ministry">{t("kinds.ministry")}</option>
                <option value="department">{t("kinds.department")}</option>
              </Select>
              <Select id="m_branch" name="branch_id" label={t("create.branch")} defaultValue="">
                {churchWide && <option value="">{t("wholeChurch")}</option>}
                {manageBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </Select>
            </div>
            <Textarea id="m_purpose" name="purpose" label={t("create.purpose")} maxLength={1000} rows={2} />
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
