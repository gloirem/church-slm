import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatMoney, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { addPledge, recordRelease, saveProject } from "@/modules/finance/actions";
import { CURRENCIES, type ProjectReport } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccounts, loadProjects } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("projectsPage.title") };
}

/** Special projects: target, pledges, what each pledger has paid, and progress of the works. */
export default async function FinanceProjectsPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const [accounts, projects] = await Promise.all([loadAccounts(access), loadProjects(access)]);
  const canManage = access.can("finance.manage");
  const canEnter = access.can("finance.enter");
  const accountOptions = accounts.map((account) => (
    <option key={account.id} value={account.id}>
      {account.name}
    </option>
  ));
  const fields = (project: ProjectReport | null) => {
    const id = project?.id ?? "new";
    return (
      <>
        <Input id={`name_${id}`} name="name" label={t("projectsPage.name")} defaultValue={project?.name ?? ""} maxLength={160} required autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id={`target_${id}`} name="target_amount" inputMode="decimal" label={t("projectsPage.target")} defaultValue={project ? String(project.target) : ""} autoComplete="off" />
          <Select id={`currency_${id}`} name="currency" label={t("record.currency")} defaultValue={project?.currency ?? "USD"}>
            {CURRENCIES.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </Select>
          <Input id={`category_${id}`} name="category" label={t("projectsPage.category")} defaultValue={project?.category ?? ""} maxLength={80} autoComplete="off" />
          <Input id={`lead_${id}`} name="lead_name" label={t("projectsPage.lead")} defaultValue={project?.lead_name ?? ""} maxLength={120} autoComplete="off" />
          <Input id={`starts_${id}`} name="starts_on" type="date" label={t("projectsPage.startsOn")} defaultValue={project?.starts_on ?? ""} />
          <Input id={`ends_${id}`} name="ends_on" type="date" label={t("projectsPage.endsOn")} defaultValue={project?.ends_on ?? ""} />
          <Select id={`account_${id}`} name="account_id" label={t("projectsPage.account")} defaultValue={project?.account_id ?? ""}>
            <option value="">{t("projectsPage.noAccount")}</option>
            {accountOptions}
          </Select>
          <Input id={`progress_${id}`} name="progress" type="number" min={0} max={100} label={t("projectsPage.progress")} defaultValue={String(project?.progress ?? 0)} />
          <Select id={`status_${id}`} name="status" label={t("entries.status")} defaultValue={project?.status === "closed" ? "closed" : "open"}>
            <option value="open">{t("projects.status.open")}</option>
            <option value="closed">{t("projects.status.closed")}</option>
          </Select>
        </div>
        <Textarea id={`description_${id}`} name="description" rows={2} label={t("projectsPage.description")} defaultValue={project?.description ?? ""} maxLength={2000} />
      </>
    );
  };

  return (
    <>
      <PageHeader title={t("projectsPage.title")} description={t("projectsPage.body")} />
      <FinanceNav current="projects" access={access} />
      {projects.length === 0 && (
        <Panel>
          <p className="text-body-sm text-neutral-600">{t("projects.none")}</p>
        </Panel>
      )}
      {projects.map((project) => {
        const money = (amount: number) => formatMoney(Number(amount), project.currency, locale);
        const pledged = project.pledges.reduce((sum, pledge) => sum + Number(pledge.amount), 0);
        const share = Number(project.target) > 0 ? Math.min(100, Math.round((Number(project.collected) * 100) / Number(project.target))) : 0;
        return (
          <Panel key={project.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-h3 font-semibold text-neutral-900">{project.name}</h2>
                <p className="text-body-sm text-neutral-600">
                  {[project.category, project.lead_name ? t("projectsPage.ledBy", { name: project.lead_name }) : null, project.starts_on ? formatShortDate(project.starts_on, locale, "UTC") : null, project.ends_on ? `→ ${formatShortDate(project.ends_on, locale, "UTC")}` : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Badge tone={project.status === "open" ? "success" : "neutral"}>{t(`projects.status.${project.status === "open" ? "open" : "closed"}`)}</Badge>
            </div>
            {project.description && <p className="text-body-sm text-neutral-700">{project.description}</p>}
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                [t("projectsPage.target"), money(project.target)],
                [t("projectsPage.pledged"), money(pledged)],
                [t("projectsPage.collected"), money(project.collected)],
                [t("projectsPage.progress"), `${project.progress} %`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-neutral-200 p-3">
                  <dt className="text-caption text-neutral-600">{label}</dt>
                  <dd className="font-display text-h3 font-semibold text-neutral-900 tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="h-2.5 overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={t("projects.collectedShare", { share })}>
              <div className="h-full rounded-full" style={{ width: `${share}%`, background: "var(--chart-1)" }} />
            </div>
            <DeleteRecord kind="fin_project" id={project.id} allowed={access.can("finance.manage")} />
            {project.pending > 0 && <Notice tone="pending">{t("projectsPage.pending", { count: project.pending })}</Notice>}
            <details open={project.pledges.length > 0 && project.pledges.length <= 12}>
              <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.pledges", { count: project.pledges.length })}</summary>
              {project.pledges.length > 0 && (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-body-sm tabular-nums">
                    <thead>
                      <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                        <th className="py-2 pr-3 font-medium">{t("projectsPage.pledger")}</th>
                        <th className="px-3 py-2 text-right font-medium">{t("projectsPage.pledgedAmount")}</th>
                        <th className="px-3 py-2 text-right font-medium">{t("projectsPage.paid")}</th>
                        <th className="py-2 pl-3 text-right font-medium">{t("projectsPage.remaining")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {project.pledges.map((pledge) => (
                        <tr key={pledge.id} className="border-b border-neutral-200 align-top last:border-0">
                          <td className="py-2.5 pr-3">
                            <span className="font-medium text-neutral-900">{pledge.name}</span>
                            {pledge.phone && <span className="block text-caption text-neutral-600">{pledge.phone}</span>}
                            <DeleteRecord kind="pledge" id={pledge.id} allowed={access.can("finance.manage")} />
                            {canEnter && project.status === "open" && accounts.length > 0 && (
                              <details className="mt-1">
                                <summary className="cursor-pointer text-caption font-semibold text-link">{t("projectsPage.release")}</summary>
                                <div className="mt-2 max-w-sm">
                                  <ActionForm action={recordRelease.bind(null, project.id, pledge.id)} labels={formLabels} submitLabel={t("projectsPage.releaseSubmit")} connected quiet>
                                    <Input id={`ra_${pledge.id}`} name="amount" inputMode="decimal" label={t("record.amount")} required autoComplete="off" />
                                    <Select id={`rc_${pledge.id}`} name="currency" label={t("record.currency")} defaultValue={project.currency}>
                                      {CURRENCIES.map((currency) => (
                                        <option key={currency}>{currency}</option>
                                      ))}
                                    </Select>
                                    <Select id={`rk_${pledge.id}`} name="account_id" label={t("record.account")} defaultValue={project.account_id ?? accounts[0]?.id}>
                                      {accountOptions}
                                    </Select>
                                    <Input id={`rd_${pledge.id}`} name="entry_date" type="date" label={t("record.date")} defaultValue={today} max={today} required />
                                  </ActionForm>
                                </div>
                              </details>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">{money(pledge.amount)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-success-ink">{money(pledge.paid)}</td>
                          <td className="py-2.5 pl-3 text-right">{money(Math.max(0, Number(pledge.amount) - Number(pledge.paid)))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </details>
            {(canEnter || canManage) && (
              <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-neutral-200 pt-3">
                {canEnter && project.status === "open" && (
                  <details>
                    <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.addPledge")}</summary>
                    <div className="mt-3 max-w-md">
                      <ActionForm action={addPledge.bind(null, project.id)} labels={formLabels} submitLabel={t("projectsPage.addPledgeSubmit")} connected resetOnSuccess>
                        <Input id={`pn_${project.id}`} name="pledger_name" label={t("projectsPage.pledger")} maxLength={160} required autoComplete="off" />
                        <Input id={`pp_${project.id}`} name="phone" type="tel" label={t("projectsPage.phone")} maxLength={40} autoComplete="off" />
                        <Input id={`pa_${project.id}`} name="amount" inputMode="decimal" label={t("projectsPage.pledgedAmountIn", { currency: project.currency })} required autoComplete="off" />
                        <Input id={`pd_${project.id}`} name="pledged_on" type="date" label={t("record.date")} defaultValue={today} />
                      </ActionForm>
                    </div>
                  </details>
                )}
                {canManage && (
                  <details>
                    <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.edit")}</summary>
                    <div className="mt-3">
                      <ActionForm action={saveProject.bind(null, project.id)} labels={formLabels} submitLabel={t("recurring.save")} connected>
                        {fields(project)}
                      </ActionForm>
                    </div>
                  </details>
                )}
              </div>
            )}
          </Panel>
        );
      })}
      {canManage && accounts.length > 0 && (
        <Panel title={t("projectsPage.new")}>
          <ActionForm action={saveProject.bind(null, null)} labels={formLabels} submitLabel={t("projectsPage.create")} connected resetOnSuccess>
            {fields(null)}
          </ActionForm>
        </Panel>
      )}
    </>
  );
}
