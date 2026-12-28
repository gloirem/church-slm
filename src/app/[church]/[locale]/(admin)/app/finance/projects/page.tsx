import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { BarPairs, HBars, Kpi, Ring } from "@/components/ui/charts";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatMonthYear, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { Checkbox, getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { addPledge, recordRelease, saveProject } from "@/modules/finance/actions";
import { CopyText } from "@/modules/finance/budget-fields";
import { addProjectStep, anonymisePledge, cancelEntry, changePledge, correctProjectStep, unconfirmPledges, validateTogether } from "@/modules/finance/detail-actions";
import { CURRENCIES, lastMonths, pledgeLeft, PROJECT_KINDS, type Pledge, type ProjectReport } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { PaymentFields } from "@/modules/finance/payment-fields";
import { loadAccounts, loadLatestRate, loadProjects } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { DeleteRecord } from "@/modules/recycle/delete-record";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("projectsPage.title") };
}

/** Special projects: target, pledges, what each pledger has paid, and progress of the works. */
export default async function FinanceProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const [accounts, projects, rate] = await Promise.all([loadAccounts(access), loadProjects(access), loadLatestRate(access)]);
  const canMove = access.can("finance.manage") || access.can("finance.authorize");
  const canValidate = access.can("finance.validate");
  const filter = query.show === "closed" || query.show === "all" ? query.show : "open";
  const shown = projects.filter((project) => filter === "all" || (filter === "closed" ? project.status !== "open" : project.status === "open"));
  const openProjects = projects.filter((project) => project.status === "open");
  const inUsd = (amount: number, currency: string) => (currency === "USD" ? Number(amount) : rate ? Number(amount) / rate : 0);
  const usd = (value: number) => formatMoney(value, "USD", locale);
  const promised = (project: ProjectReport) => project.pledges.reduce((sum, pledge) => sum + Number(pledge.amount), 0);
  const given = (pledge: Pledge, status: string) => pledge.payments.filter((payment) => payment.status === status).reduce((sum, payment) => sum + Number(payment.amount), 0);
  const targetAll = openProjects.reduce((sum, project) => sum + inUsd(project.target, project.currency), 0);
  const pledgedAll = openProjects.reduce((sum, project) => sum + inUsd(promised(project), project.currency), 0);
  const collectedAll = openProjects.reduce((sum, project) => sum + inUsd(project.collected, project.currency), 0);
  const percent = (value: number, of: number) => `${formatNumber(of > 0 ? Math.round((value * 100) / of) : 0, locale)}\u00a0%`;
  const everyone = projects.flatMap((project) => project.pledges.map((pledge) => ({ project, pledge })));
  const givers = everyone.filter(({ pledge }) => pledge.payments.length > 0).sort((a, b) => inUsd(given(b.pledge, "validated") + given(b.pledge, "pending"), b.project.currency) - inUsd(given(a.pledge, "validated") + given(a.pledge, "pending"), a.project.currency));
  const reminders = everyone.filter(({ project, pledge }) => project.status === "open" && pledgeLeft(pledge) > 0).sort((a, b) => inUsd(pledgeLeft(b.pledge), b.project.currency) - inUsd(pledgeLeft(a.pledge), a.project.currency));
  const several = new Set(givers.map(({ project }) => project.id)).size > 1;
  const totals = new Map<string, number>();
  for (const { project, pledge } of everyone) totals.set(pledge.name, (totals.get(pledge.name) ?? 0) + inUsd(pledge.amount, project.currency));
  const largest = [...totals].filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const sixMonths = lastMonths(today, 6).reverse();
  const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");
  const message = [
    t("projectsPage.shareTitle", { date: formatShortDate(today, locale, "UTC") }),
    ...givers.map(({ project, pledge }, index) => {
      const waiting = given(pledge, "pending");
      return `${index + 1}. ${pledge.name} : ${formatMoney(given(pledge, "validated"), project.currency, locale)}${waiting > 0 ? ` (+ ${formatMoney(waiting, project.currency, locale)} ${t("projectsPage.waitingShort")})` : ""}${several ? ` · ${project.name}` : ""}`;
    }),
    `${t("budgetPage.total")} : ${usd(givers.reduce((sum, { project, pledge }) => sum + inUsd(given(pledge, "validated"), project.currency), 0))}`,
  ].map(plain).join("\n");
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
          <Select id={`category_${id}`} name="category" label={t("projectsPage.category")} defaultValue={project?.category ?? PROJECT_KINDS[0]}>
            {[...new Set([...PROJECT_KINDS, ...(project?.category ? [project.category] : [])])].map((kind) => (
              <option key={kind}>{kind}</option>
            ))}
          </Select>
          <Input id={`lead_${id}`} name="lead_name" label={t("projectsPage.lead")} defaultValue={project?.lead_name ?? ""} maxLength={120} autoComplete="off" />
          <Input id={`starts_${id}`} name="starts_on" type="date" label={t("projectsPage.startsOn")} defaultValue={project?.starts_on ?? ""} />
          <Input id={`ends_${id}`} name="ends_on" type="date" label={t("projectsPage.endsOn")} defaultValue={project?.ends_on ?? ""} />
          <Select id={`account_${id}`} name="account_id" label={t("projectsPage.account")} defaultValue={project ? (project.account_id ?? "") : "own"}>
            {!project?.account_id && <option value="own">{t("projectsPage.ownAccount")}</option>}
            <option value="">{t("projectsPage.noAccount")}</option>
            {accountOptions}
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
      {projects.length > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Kpi label={t("projectsPage.openCount")} value={formatNumber(openProjects.length, locale)} note={t("projectsPage.closedCount", { count: projects.length - openProjects.length })} />
            <Kpi label={t("projectsPage.pledgedShare")} value={percent(pledgedAll, targetAll)} note={`${usd(pledgedAll)} / ${usd(targetAll)}`} />
            <Kpi label={t("projectsPage.collectedShare")} value={percent(collectedAll, targetAll)} note={t("projectsPage.received", { amount: usd(collectedAll) })} />
            <Kpi label={t("projectsPage.pledgers")} value={formatNumber(new Set(everyone.map(({ pledge }) => pledge.name)).size, locale)} />
            <Kpi label={t("projectsPage.keptShare")} value={percent(collectedAll, pledgedAll)} />
            <Kpi label={t("projectsPage.stillToCome")} value={`${formatNumber(Math.round(Math.max(0, pledgedAll - collectedAll)), locale)}\u00a0USD`} />
          </dl>
          <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">
            <Panel title={t("projectsPage.givers", { count: givers.length })}>
              {givers.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("projectsPage.giversNone")}</p>
              ) : (
                <>
                  <ul className="flex max-h-96 flex-col divide-y divide-neutral-200 overflow-y-auto pr-1">
                    {givers.map(({ project, pledge }) => (
                      <li key={pledge.id} className="flex items-baseline justify-between gap-3 py-2 text-body-sm">
                        <span className="min-w-0">
                          <span className="font-medium text-neutral-900">{pledge.name}</span>
                          <span className="block text-caption text-neutral-600">
                            {[several ? project.name : null, t("projectsPage.lastPaid", { date: formatShortDate(pledge.payments[pledge.payments.length - 1].on, locale, "UTC") }), Number(pledge.amount) > 0 ? t("projectsPage.promisedShort", { amount: formatMoney(Number(pledge.amount), project.currency, locale) }) : t("projectsPage.toConfirm")].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="text-right font-semibold whitespace-nowrap tabular-nums">
                          {formatMoney(given(pledge, "validated"), project.currency, locale)}
                          {given(pledge, "pending") > 0 && <span className="block text-caption font-normal text-warning-ink">+ {formatMoney(given(pledge, "pending"), project.currency, locale)} {t("projectsPage.waitingShort")}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <CopyText text={message} labels={{ copy: t("projectsPage.copy"), copied: t("projectsPage.copied"), manual: t("projectsPage.copyManual") }} />
                </>
              )}
            </Panel>
            <Panel title={t("projectsPage.reminders", { count: reminders.length })}>
              {reminders.length === 0 ? (
                <p className="text-body-sm text-neutral-600">{t("projectsPage.remindersNone")}</p>
              ) : (
                <ul className="flex max-h-96 flex-col divide-y divide-neutral-200 overflow-y-auto pr-1">
                  {reminders.map(({ project, pledge }) => {
                    const phone = (pledge.phone ?? "").replace(/\D/g, "").replace(/^0/, "243");
                    const left = formatMoney(pledgeLeft(pledge), project.currency, locale);
                    return (
                      <li key={pledge.id} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                        <span className="min-w-0">
                          <span className="font-medium text-neutral-900">{pledge.name}</span>
                          <span className="block text-caption text-neutral-600">{[project.name, pledge.payments.length > 0 ? t("projectsPage.lastPaid", { date: formatShortDate(pledge.payments[pledge.payments.length - 1].on, locale, "UTC") }) : t("projectsPage.neverPaid")].join(" · ")}</span>
                        </span>
                        <span className="flex flex-col items-end gap-1 text-right font-semibold whitespace-nowrap tabular-nums">
                          {left}
                          {phone.length >= 9 && (
                            <a href={`https://wa.me/${phone}?text=${encodeURIComponent(plain(t("projectsPage.reminderText", { name: pledge.name, project: project.name, amount: left })))}`} target="_blank" rel="noopener noreferrer" className="text-caption font-semibold text-link underline underline-offset-4">
                              WhatsApp
                            </a>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            <Panel title={t("projectsPage.sixMonths")} description={t("projectsPage.sixMonthsBody")}>
              <BarPairs label={t("projectsPage.sixMonths")} names={[t("projectsPage.paid"), t("projectsPage.pledged")]} format={(value) => formatNumber(Math.round(value), locale)} data={sixMonths.map((month) => ({ label: formatMonthYear(month, locale).slice(0, 3), a: projects.reduce((sum, project) => sum + Number(project.months[month] ?? 0), 0), b: everyone.filter(({ pledge }) => pledge.pledged_on?.startsWith(month)).reduce((sum, { project, pledge }) => sum + inUsd(pledge.amount, project.currency), 0) }))} />
            </Panel>
            <Panel title={t("projectsPage.largest")} description={t("projectsPage.largestBody")}>{largest.length === 0 ? <p className="text-body-sm text-neutral-600">{t("projectsPage.noPledge")}</p> : <HBars format={usd} rows={largest.map(([label, value]) => ({ label, value }))} />}</Panel>
          </div>
          <nav aria-label={t("projectsPage.title")} className="flex flex-wrap gap-2">
            {(["open", "closed", "all"] as const).map((key) => (
              <Link key={key} href={`/app/finance/projects?show=${key}`} aria-current={key === filter ? "page" : undefined} className={buttonClasses(key === filter ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
                {t(`projectsPage.show.${key}`)}
              </Link>
            ))}
          </nav>
          {shown.length === 0 && <p className="text-body-sm text-neutral-600">{t("projectsPage.noneHere")}</p>}
        </>
      )}
      {shown.map((project) => {
        const money = (amount: number) => formatMoney(Number(amount), project.currency, locale);
        const pledged = promised(project);
        const unconfirmed = project.pledges.filter((pledge) => Number(pledge.amount) === 0).length;
        const lastStep = project.steps[project.steps.length - 1];
        return (
          <Panel key={project.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-h3 font-semibold text-neutral-900">{project.name}</h2>
                <p className="text-body-sm text-neutral-600">
                  {[project.category, project.lead_name ? t("projectsPage.ledBy", { name: project.lead_name }) : null, [project.starts_on, project.ends_on].filter((day) => day !== null).map((day) => formatShortDate(day, locale, "UTC")).join(" → ") || null].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Badge tone={project.status === "open" ? "success" : "neutral"}>{t(`projects.status.${project.status === "open" ? "open" : "closed"}`)}</Badge>
            </div>
            {project.description && <p className="text-body-sm text-neutral-700">{project.description}</p>}
            <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
              <div className="flex justify-center gap-6">
                <Ring label={t("projectsPage.pledged")} value={pledged} of={Number(project.target)} caption={money(pledged)} color={1} size="sm" />
                <Ring label={t("projectsPage.collected")} value={Number(project.collected)} of={Number(project.target)} caption={money(project.collected)} color={0} size="sm" />
              </div>
              <div className="flex min-w-0 flex-col gap-3">
                <p className="text-body text-neutral-900">
                  {t("projectsPage.target")} <strong className="text-h3 tabular-nums">{money(project.target)}</strong>
                </p>
                <p className="text-body-sm text-neutral-700">
                  {[t("projectsPage.pledgerCount", { count: project.pledges.length }), unconfirmed > 0 ? t("projectsPage.unconfirmedCount", { count: unconfirmed }) : null, t("projectsPage.kept", { percent: percent(Number(project.collected), pledged) }), Number(project.pending_amount) > 0 ? t("projectsPage.pendingAmount", { amount: money(project.pending_amount) }) : null].filter(Boolean).join(" · ")}
                </p>
                <div>
                  <p className="flex justify-between text-body-sm font-semibold text-neutral-900">
                    <span>{t("projectsPage.progressTitle")}</span>
                    <span className="tabular-nums">{project.progress} %</span>
                  </p>
                  <div className="mt-1 h-3 overflow-hidden rounded-full bg-neutral-100" role="img" aria-label={`${t("projectsPage.progressTitle")} ${project.progress} %`}>
                    <div className="h-full rounded-full" style={{ width: `${project.progress}%`, background: "var(--chart-1)" }} />
                  </div>
                  {lastStep && <p className="mt-1 text-caption text-neutral-600">{t("projectsPage.stepBy", { date: formatShortDate(lastStep.at, locale, church.timeZone), name: lastStep.by, comment: lastStep.comment })}</p>}
                </div>
              </div>
            </div>
            {project.status !== "open" && project.closing_note && <Notice tone="info">{t("projectsPage.closedBy", { date: project.closed_on ? formatShortDate(project.closed_on, locale, "UTC") : "—", name: project.closed_by_name ?? "—", note: project.closing_note })}</Notice>}
            {project.steps.length > 0 && (
              <details>
                <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.steps", { count: project.steps.length })}</summary>
                <ol className="mt-2 flex flex-col gap-3 border-l-2 border-neutral-200 pl-4">
                  {project.steps
                    .map((step, index) => ({ step, index }))
                    .reverse()
                    .map(({ step, index }) => (
                      <li key={index} className="text-body-sm">
                        <strong className="tabular-nums">{step.percent} %</strong> · {step.comment}
                        <span className="block text-caption text-neutral-600">
                          {formatShortDate(step.at, locale, church.timeZone)} · {step.by}
                        </span>
                        {(step.corrections ?? []).map((correction, k) => (
                          <span key={k} className="block text-caption text-neutral-600">
                            {t("projectsPage.corrected", { date: formatShortDate(correction.at, locale, church.timeZone), name: correction.by, percent: correction.percent, comment: correction.comment, reason: correction.reason })}
                          </span>
                        ))}
                        {canMove && (
                          <details>
                            <summary className="cursor-pointer text-caption font-semibold text-link">{t("projectsPage.correctStep")}</summary>
                            <div className="mt-2 max-w-md">
                              <ActionForm action={correctProjectStep.bind(null, project.id, index)} labels={formLabels} submitLabel={t("projectsPage.correctSave")} connected quiet>
                                <Input id={`cp_${project.id}${index}`} name="percent" inputMode="numeric" label={t("projectsPage.percent")} defaultValue={String(step.percent)} required autoComplete="off" />
                                <Textarea id={`cc_${project.id}${index}`} name="comment" rows={2} label={t("projectsPage.stepComment")} defaultValue={step.comment} maxLength={1000} required />
                                <Input id={`cr_${project.id}${index}`} name="reason" label={t("projectsPage.correctReason")} maxLength={300} required autoComplete="off" />
                              </ActionForm>
                            </div>
                          </details>
                        )}
                      </li>
                    ))}
                </ol>
              </details>
            )}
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
                            {pledge.pledged_on && <span className="block text-caption text-neutral-600">{t("projectsPage.pledgedOn", { date: formatShortDate(pledge.pledged_on, locale, "UTC") })}</span>}
                            {pledge.payments.length > 0 && (
                              <ul className="text-caption text-neutral-600 tabular-nums">
                                {pledge.payments.map((payment) => (
                                  <li key={payment.id}>
                                    {formatShortDate(payment.on, locale, "UTC")} : {money(payment.amount)}
                                    {payment.status === "pending" && ` (${t("projectsPage.waitingShort")})`}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {canValidate && pledge.payments.some((payment) => payment.status === "pending" && payment.entered_by !== access.userId) && <ActionForm action={validateTogether.bind(null, "pledge_id", pledge.id)} labels={formLabels} submitLabel={t("entries.validate")} variant="secondary" connected quiet />}
                            {canEnter &&
                              pledge.payments
                                .filter((payment) => payment.status === "pending" && payment.entered_by === access.userId)
                                .map((payment) => (
                                  <span key={payment.id} className="block">
                                    <span className="block text-caption text-neutral-600">{t("entries.yours")}</span>
                                    <ActionForm action={cancelEntry.bind(null, payment.id)} labels={formLabels} submitLabel={t("projectsPage.takeBack", { amount: money(payment.amount) })} variant="ghost" connected quiet confirm={t("entries.takeBackConfirm")} />
                                  </span>
                                ))}
                            {(canEnter || canManage) && (
                              <details className="mt-1">
                                <summary className="cursor-pointer text-caption font-semibold text-link">{t("projectsPage.changePledge")}</summary>
                                <div className="mt-2 flex max-w-sm flex-col gap-3">
                                  <ActionForm action={changePledge.bind(null, pledge.id)} labels={formLabels} submitLabel={t("recurring.save")} connected quiet>
                                    <Input id={`en_${pledge.id}`} name="pledger_name" label={t("projectsPage.pledger")} defaultValue={pledge.name} maxLength={160} required autoComplete="off" />
                                    <Input id={`ea_${pledge.id}`} name="amount" inputMode="decimal" label={t("projectsPage.pledgedAmountIn", { currency: project.currency })} helper={t("projectsPage.zeroHelper")} defaultValue={Number(pledge.amount) ? String(pledge.amount) : ""} autoComplete="off" />
                                    <Input id={`ep_${pledge.id}`} name="phone" type="tel" label={t("projectsPage.phone")} defaultValue={pledge.phone ?? ""} maxLength={40} autoComplete="off" />
                                    <Input id={`er_${pledge.id}`} name="reason" label={t("projectsPage.changeReason")} maxLength={300} autoComplete="off" />
                                  </ActionForm>
                                  {pledge.history.length > 0 && (
                                    <ul className="text-caption text-neutral-600">
                                      {pledge.history.map((change, k) => (
                                        <li key={k}>
                                          {formatShortDate(change.at, locale, church.timeZone)} : {change.from ? money(change.from) : t("projectsPage.toConfirm")} → {change.to ? money(change.to) : t("projectsPage.toConfirm")} ({change.by}){change.reason && ` · ${change.reason}`}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  {!pledge.anonymous && <ActionForm action={anonymisePledge.bind(null, pledge.id)} labels={formLabels} submitLabel={t("projectsPage.anonymise")} variant="ghost" connected quiet confirm={t("projectsPage.anonymiseConfirm", { name: pledge.name })} />}
                                </div>
                              </details>
                            )}
                            <DeleteRecord kind="pledge" id={pledge.id} allowed={access.can("finance.manage")} />
                            {canEnter && accounts.length > 0 && (
                              <details className="mt-1">
                                <summary className="cursor-pointer text-caption font-semibold text-link">{t("projectsPage.release")}</summary>
                                <div className="mt-2 max-w-sm">
                                  <ActionForm action={recordRelease.bind(null, project.id, pledge.id)} labels={formLabels} submitLabel={t("projectsPage.releaseSubmit")} connected quiet>
                                    <Input id={`ra_${pledge.id}`} name="amount" inputMode="decimal" label={t("record.amount")} defaultValue={pledgeLeft(pledge) > 0 ? String(pledgeLeft(pledge)) : ""} required autoComplete="off" />
                                    <Select id={`rc_${pledge.id}`} name="currency" label={t("record.currency")} defaultValue={project.currency}>
                                      {CURRENCIES.map((currency) => (
                                        <option key={currency}>{currency}</option>
                                      ))}
                                    </Select>
                                    <Select id={`rk_${pledge.id}`} name="account_id" label={t("record.account")} defaultValue={project.account_id ?? accounts[0]?.id}>
                                      {accountOptions}
                                    </Select>
                                    <Input id={`rd_${pledge.id}`} name="entry_date" type="date" label={t("record.date")} defaultValue={today} max={today} required />
                                    <PaymentFields id={`rp_${pledge.id}`} />
                                  </ActionForm>
                                </div>
                              </details>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">{Number(pledge.amount) ? money(pledge.amount) : <Badge tone="info">{t("projectsPage.toConfirm")}</Badge>}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-success-ink">{money(pledge.paid)}</td>
                          <td className="py-2.5 pl-3 text-right">{!Number(pledge.amount) ? "—" : pledgeLeft(pledge) > 0 ? money(pledgeLeft(pledge)) : given(pledge, "pending") > 0 ? <Badge tone="warning">{t("projectsPage.waitingShort")}</Badge> : <Badge tone="success">{t("projectsPage.settled")}</Badge>}</td>
                        </tr>
                      ))}
                      <tr className="border-t-2 border-neutral-300 font-semibold">
                        <td className="py-2.5 pr-3">{t("budgetPage.total")}</td>
                        <td className="px-3 py-2.5 text-right">{money(pledged)}</td>
                        <td className="px-3 py-2.5 text-right">{money(project.pledges.reduce((sum, pledge) => sum + Number(pledge.paid), 0))}</td>
                        <td className="py-2.5 pl-3 text-right">{money(project.pledges.reduce((sum, pledge) => sum + pledgeLeft(pledge), 0))}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
              {(canEnter || canManage) && project.pledges.filter((pledge) => Number(pledge.amount) > 0).length > 1 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.unconfirm")}</summary>
                  <div className="mt-2 max-w-lg">
                    <p className="pb-2 text-body-sm text-neutral-700">{t("projectsPage.unconfirmBody")}</p>
                    <ActionForm action={unconfirmPledges.bind(null, project.id)} labels={formLabels} submitLabel={t("projectsPage.unconfirmSubmit")} variant="secondary" connected quiet>
                      <ul className="flex flex-col divide-y divide-neutral-200">
                        {project.pledges
                          .filter((pledge) => Number(pledge.amount) > 0)
                          .map((pledge) => (
                            <li key={pledge.id}>
                              <label className="flex min-h-11 items-center gap-3 text-body-sm">
                                <input type="checkbox" name="pledge" value={pledge.id} defaultChecked={pledge.payments.length === 0} className="size-5 accent-[var(--brand-primary)]" />
                                <span className="min-w-0 flex-1">{pledge.name}</span>
                                <span className="text-neutral-600 tabular-nums">{money(pledge.amount)}</span>
                              </label>
                            </li>
                          ))}
                      </ul>
                      <Input id={`ur_${project.id}`} name="reason" label={t("projectsPage.changeReason")} maxLength={300} autoComplete="off" />
                    </ActionForm>
                  </div>
                </details>
              )}
            </details>
            {(canEnter || canManage || canMove) && (
              <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-neutral-200 pt-3">
                {canEnter && project.status === "open" && (
                  <details>
                    <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.addPledge")}</summary>
                    <div className="mt-3 max-w-md">
                      <ActionForm action={addPledge.bind(null, project.id)} labels={formLabels} submitLabel={t("projectsPage.addPledgeSubmit")} connected resetOnSuccess>
                        <Input id={`pn_${project.id}`} name="pledger_name" label={t("projectsPage.pledger")} maxLength={160} required autoComplete="off" />
                        <Input id={`pp_${project.id}`} name="phone" type="tel" label={t("projectsPage.phone")} maxLength={40} autoComplete="off" />
                        <Input id={`pa_${project.id}`} name="amount" inputMode="decimal" label={t("projectsPage.pledgedAmountIn", { currency: project.currency })} helper={t("projectsPage.zeroHelper")} autoComplete="off" />
                        <Input id={`pd_${project.id}`} name="pledged_on" type="date" label={t("record.date")} defaultValue={today} max={today} />
                        <Checkbox id={`pw_${project.id}`} name="now" label={t("projectsPage.payNow")} defaultChecked={false} />
                        <Select id={`pk_${project.id}`} name="account_id" label={t("projectsPage.payNowAccount")} defaultValue={project.account_id ?? accounts[0]?.id}>
                          {accountOptions}
                        </Select>
                      </ActionForm>
                    </div>
                  </details>
                )}
                {canMove && project.status === "open" && (
                  <>
                    <details>
                      <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.addStep")}</summary>
                      <div className="mt-3 max-w-md">
                        <ActionForm action={addProjectStep.bind(null, project.id, false)} labels={formLabels} submitLabel={t("projectsPage.stepSave")} connected resetOnSuccess>
                          <Input id={`sp_${project.id}`} name="percent" inputMode="numeric" label={t("projectsPage.percent")} defaultValue={String(project.progress)} required autoComplete="off" />
                          <Textarea id={`sc_${project.id}`} name="comment" rows={2} label={t("projectsPage.stepComment")} helper={t("projectsPage.stepHelper")} maxLength={980} required />
                        </ActionForm>
                      </div>
                    </details>
                    <details>
                      <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("projectsPage.close")}</summary>
                      <div className="mt-3 max-w-md">
                        <p className="pb-3 text-body-sm text-neutral-700">{t("projectsPage.closeBody")}</p>
                        <ActionForm action={addProjectStep.bind(null, project.id, true)} labels={formLabels} submitLabel={t("projectsPage.closeSubmit")} variant="danger" connected>
                          <Input id={`fp_${project.id}`} name="percent" inputMode="numeric" label={t("projectsPage.finalPercent")} defaultValue={String(project.progress || 100)} required autoComplete="off" />
                          <Textarea id={`fc_${project.id}`} name="comment" rows={3} label={t("projectsPage.closing")} maxLength={980} required />
                        </ActionForm>
                      </div>
                    </details>
                  </>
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
