import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatMonthYear, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { payRequest, saveThresholds, signRequest, submitRequest } from "@/modules/finance/actions";
import { resubmitRequest } from "@/modules/finance/desk-actions";
import { RequestFiles } from "@/modules/finance/request-files";
import { CURRENCIES, isRequestFilter, isRequestStatus, isRubric, REQUEST_FILTERS, RUBRICS, STEP_KEYS, STEP_PERMISSIONS, type RequestFilter } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { budgetUse } from "@/modules/finance/book";
import { loadAccounts, loadActivitySpending, loadBook, loadPlanSource, loadRequests, loadThresholds, type RequestRow } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("requests.title") };
}

/** Disbursement requests: each follows the circuit its amount calls for, then the treasurer pays it out. */
export default async function FinanceRequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const money = (amount: number, currency: string) => formatMoney(amount, currency === "CDF" ? "CDF" : "USD", locale);
  const thisYear = Number(today.slice(0, 4));
  const [accounts, requests, thresholds, { source }, books, spending] = await Promise.all([
    loadAccounts(access),
    loadRequests(access),
    loadThresholds(access),
    loadPlanSource(access, [thisYear, thisYear + 1], today),
    Promise.all([thisYear, thisYear + 1].map(async (year) => [year, await loadBook(access, `${year}-01-01`, `${year}-12-31`)] as const)),
    loadActivitySpending(access),
  ]);
  const uses = new Map(books.map(([year, book]) => [year, budgetUse(source, book, year)]));
  /** How much of its budget a request uses, counting everything already paid or waiting. */
  const impact = (request: RequestRow) => {
    const activity = request.activity_id ? source.activities.find((row) => row.id === request.activity_id) : undefined;
    const year = Number((request.due_on ?? request.created_at).slice(0, 4));
    const use = activity ? { planned: activity.expense, used: spending.get(activity.id) ?? 0 } : uses.get(year)?.find((row) => row.kind === request.kind);
    if (!use || use.planned <= 0) return null;
    const percent = Math.round((use.used * 100) / use.planned);
    const values = { percent, used: money(use.used, "USD"), planned: money(use.planned, "USD") };
    return <Notice tone={percent >= 90 ? "pending" : "info"}>{activity ? t("requests.impactActivity", { ...values, name: activity.title }) : t("requests.impactKind", { ...values, year, kind: t(`detail.kinds.${request.kind === "fixe" || request.kind === "courante" ? request.kind : "ponctuelle"}`) })}</Notice>;
  };
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const stepCode = (request: RequestRow) => request.circuit[request.step] ?? 0;
  const canSign = (request: RequestRow) =>
    request.status === "in_progress" && access.can(STEP_PERMISSIONS[stepCode(request)] ?? "finance.authorize") && !request.events.some((event) => event.action === "approved" && event.round === request.round && event.actor === access.userId);
  const canPay = (request: RequestRow) => request.status === "authorized" && access.can("finance.enter");
  const matches: Record<RequestFilter, (request: RequestRow) => boolean> = {
    mine: (request) => canSign(request) || canPay(request),
    in_progress: (request) => request.status === "in_progress",
    authorized: (request) => request.status === "authorized",
    paid: (request) => request.status === "paid",
    rejected: (request) => request.status === "rejected",
    all: () => true,
  };
  const canAttach = (["finance.request", "finance.enter", "finance.validate", "finance.approve", "finance.authorize"] as const).some((permission) => access.can(permission));
  const fileLabels = { title: t("requests.files"), none: t("requests.filesNone"), add: t("requests.addFile"), saving: t("requests.savingFile"), failed: t("requests.fileFailed"), open: t("requests.openFile"), close: t("requests.closeFile") };
  const mine = requests.filter(matches.mine).length;
  const filter: RequestFilter = isRequestFilter(query.f) ? query.f : mine > 0 ? "mine" : "in_progress";
  const shown = requests.filter(matches[filter]);
  const tone = { in_progress: "warning", authorized: "info", paid: "success", rejected: "danger" } as const;

  return (
    <>
      <PageHeader title={t("requests.title")} description={t("requests.body")} />
      <FinanceNav current="requests" access={access} />
      <nav aria-label={t("requests.filterLabel")} className="flex flex-wrap gap-2">
        {REQUEST_FILTERS.map((key) => (
          <Link key={key} href={`/app/finance/requests?f=${key}`} aria-current={key === filter ? "page" : undefined} className={buttonClasses(key === filter ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
            {t(`requests.filters.${key}`)} · {requests.filter(matches[key]).length}
          </Link>
        ))}
      </nav>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-4">
          {shown.length === 0 && (
            <Panel>
              <p className="text-body-sm text-neutral-600">{t("requests.none")}</p>
            </Panel>
          )}
          {shown.map((request) => {
            const status = isRequestStatus(request.status) ? request.status : "in_progress";
            return (
              <article key={request.id} className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-neutral-0 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-caption font-semibold tracking-wide text-neutral-600 uppercase">
                      {request.reference}
                      {request.auto && ` · ${t("requests.auto")}`}
                    </p>
                    <h2 className="text-h3 font-semibold text-neutral-900">{request.subject}</h2>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-h3 font-semibold text-neutral-900 tabular-nums">{money(request.amount, request.currency)}</p>
                    <Badge tone={tone[status]}>{t(`requests.status.${status}`)}</Badge>
                  </div>
                </div>
                <p className="text-body-sm text-neutral-600">
                  {[
                    accountName.get(request.account_id),
                    isRubric(request.rubric) ? t(`rubrics.${request.rubric}`) : null,
                    request.beneficiary ? t("requests.for", { name: request.beneficiary }) : null,
                    request.due_on ? t("requests.due", { date: formatShortDate(request.due_on, locale, "UTC") }) : null,
                    t("requests.by", { name: request.requested_by_name ?? "—" }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="text-body-sm text-neutral-900">{request.justification}</p>
                <ol className="flex flex-wrap gap-2" aria-label={t("requests.circuit")}>
                  {request.circuit.map((code, index) => {
                    const done = index < request.step;
                    const current = status === "in_progress" && index === request.step;
                    return (
                      <li key={index} className={`rounded-full px-2.5 py-1 text-caption font-semibold ${done ? "bg-success-soft text-success-ink" : current ? "bg-warning-soft text-warning-ink" : "bg-neutral-100 text-neutral-600"}`}>
                        {done ? "✓ " : ""}
                        {t(`steps.${STEP_KEYS[code] ?? "council"}`)}
                      </li>
                    );
                  })}
                  <li className={`rounded-full px-2.5 py-1 text-caption font-semibold ${status === "paid" ? "bg-success-soft text-success-ink" : status === "authorized" ? "bg-warning-soft text-warning-ink" : "bg-neutral-100 text-neutral-600"}`}>
                    {status === "paid" ? "✓ " : ""}
                    {t("steps.payment")}
                  </li>
                </ol>
                {(status === "in_progress" || status === "authorized") && impact(request)}
                {status === "rejected" && request.reject_reason && <Notice tone="error">{t("requests.rejectedFor", { reason: request.reject_reason })}</Notice>}
                <RequestFiles
                  requestId={request.id}
                  canAdd={canAttach && status !== "paid" && request.files.length < 8}
                  labels={fileLabels}
                  files={request.files.map((file) => ({ id: file.id, name: file.name, detail: `${file.added_by_name ?? "—"} · ${formatShortDate(file.created_at, locale, church.timeZone)}` }))}
                />
                {status === "rejected" && access.can("finance.request") && (
                  <details className="border-t border-neutral-200 pt-3">
                    <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("requests.correct")}</summary>
                    <p className="mb-3 text-body-sm text-neutral-700">{t("requests.correctBody")}</p>
                    <ActionForm action={resubmitRequest.bind(null, request.id, request.rubric)} labels={formLabels} submitLabel={t("requests.resubmit")} connected>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Input id={`ra_${request.id}`} name="amount" inputMode="decimal" label={`${t("record.amount")} (${request.currency})`} defaultValue={String(request.amount)} required autoComplete="off" />
                        <Input id={`rb_${request.id}`} name="beneficiary" label={t("requests.beneficiary")} defaultValue={request.beneficiary ?? ""} maxLength={160} autoComplete="off" />
                      </div>
                      <Textarea id={`rj_${request.id}`} name="justification" rows={3} label={t("requests.correctReason")} helper={t("requests.justificationHelper")} defaultValue={request.justification} maxLength={600} required />
                    </ActionForm>
                  </details>
                )}
                {canSign(request) && (
                  <div className="flex flex-wrap items-start gap-3 border-t border-neutral-200 pt-3">
                    <ActionForm action={signRequest.bind(null, request.id, "approved")} labels={formLabels} submitLabel={t("requests.approve", { step: t(`steps.${STEP_KEYS[stepCode(request)] ?? "council"}`) })} connected quiet>
                      <Input id={`c_${request.id}`} name="note" label={t("requests.comment")} maxLength={300} autoComplete="off" />
                    </ActionForm>
                    <details>
                      <summary className="cursor-pointer py-2 text-body-sm font-semibold text-neutral-700">{t("entries.reject")}</summary>
                      <ActionForm action={signRequest.bind(null, request.id, "rejected")} labels={formLabels} submitLabel={t("entries.rejectConfirm")} variant="danger" connected quiet>
                        <Input id={`r_${request.id}`} name="note" label={t("entries.reason")} maxLength={300} required autoComplete="off" />
                      </ActionForm>
                    </details>
                  </div>
                )}
                {canPay(request) && (
                  <div className="border-t border-neutral-200 pt-3">
                    <ActionForm action={payRequest.bind(null, request.id)} labels={formLabels} submitLabel={t("requests.pay")} connected quiet confirm={t("requests.payConfirm", { amount: money(request.amount, request.currency), account: accountName.get(request.account_id) ?? "" })}>
                      <Input id={`p_${request.id}`} name="paid_on" type="date" label={t("requests.paidOn")} defaultValue={request.grid_on && request.grid_on <= today ? request.grid_on : today} max={today} required />
                    </ActionForm>
                  </div>
                )}
                <details>
                  <summary className="cursor-pointer text-body-sm font-semibold text-link">{t("requests.history", { count: request.events.length })}</summary>
                  <ul className="mt-2 flex flex-col gap-1.5 text-body-sm text-neutral-700">
                    {request.events.map((event, index) => (
                      <li key={index}>
                        <span className="text-neutral-600 tabular-nums">{formatShortDate(event.created_at, locale, church.timeZone)}</span> ·{" "}
                        {event.action === "approved" || event.action === "rejected"
                          ? t(`requests.events.${event.action}`, { step: t(`steps.${STEP_KEYS[event.step_code ?? 0] ?? "council"}`) })
                          : t(`requests.events.${event.action === "generated" ? "generated" : event.action === "paid" || event.action === "resubmitted" || event.action === "attached" || event.action === "changed" || event.action === "cancelled" ? event.action : "submitted"}`)}{" "}
                        · {event.actor_name ?? "—"}
                        {event.note && ` · « ${event.note} »`}
                      </li>
                    ))}
                  </ul>
                </details>
              </article>
            );
          })}
        </div>

        <div className="flex flex-col gap-6">
          <Panel title={t("requests.circuit")}>
            <p className="text-body-sm text-neutral-700">
              {t("requests.circuitBody", {
                usdLow: money(thresholds.usd_low, "USD"),
                cdfLow: money(thresholds.cdf_low, "CDF"),
                usdHigh: money(thresholds.usd_high, "USD"),
                cdfHigh: money(thresholds.cdf_high, "CDF"),
              })}
            </p>
            {access.can("finance.manage") && (
              <details>
                <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("requests.thresholds")}</summary>
                <ActionForm action={saveThresholds} labels={formLabels} submitLabel={t("requests.saveThresholds")} connected>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input id="usd_low" name="usd_low" inputMode="decimal" label={t("requests.lowUsd")} defaultValue={String(thresholds.usd_low)} required />
                    <Input id="usd_high" name="usd_high" inputMode="decimal" label={t("requests.highUsd")} defaultValue={String(thresholds.usd_high)} required />
                    <Input id="cdf_low" name="cdf_low" inputMode="numeric" label={t("requests.lowCdf")} defaultValue={String(thresholds.cdf_low)} required />
                    <Input id="cdf_high" name="cdf_high" inputMode="numeric" label={t("requests.highCdf")} defaultValue={String(thresholds.cdf_high)} required />
                  </div>
                </ActionForm>
              </details>
            )}
          </Panel>
          {access.can("finance.request") && accounts.length > 0 && (
            <Panel title={t("requests.new")} description={t("requests.newBody")}>
              <ActionForm action={submitRequest} labels={formLabels} submitLabel={t("requests.submit")} connected resetOnSuccess>
                <Input id="subject" name="subject" label={t("requests.subject")} maxLength={160} required autoComplete="off" />
                <Select id="rubric" name="rubric" label={t("record.rubric")} defaultValue="" required>
                  <option value="" disabled>
                    {t("requests.chooseRubric")}
                  </option>
                  {RUBRICS.map((key) => (
                    <option key={key} value={key}>
                      {t(`rubrics.${key}`)}
                    </option>
                  ))}
                </Select>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input id="amount" name="amount" inputMode="decimal" label={t("record.amount")} required autoComplete="off" />
                  <Select id="currency" name="currency" label={t("record.currency")} defaultValue="USD">
                    {CURRENCIES.map((currency) => (
                      <option key={currency}>{currency}</option>
                    ))}
                  </Select>
                  <Select id="account_id" name="account_id" label={t("record.account")} defaultValue={accounts[0]?.id}>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                  <Input id="due_on" name="due_on" type="date" label={t("requests.dueOn")} />
                </div>
                <Input id="beneficiary" name="beneficiary" label={t("requests.beneficiary")} maxLength={160} autoComplete="off" />
                {source.activities.length > 0 && (
                  <Select id="activity_id" name="activity_id" label={t("requests.activity")} helper={t("requests.activityHelper")} defaultValue="">
                    <option value="">{t("requests.noActivity")}</option>
                    {source.activities.map((activity) => (
                      <option key={activity.id} value={activity.id}>
                        {activity.title} · {formatMonthYear(activity.starts_on.slice(0, 7), locale)}
                      </option>
                    ))}
                  </Select>
                )}
                <Textarea id="justification" name="justification" rows={3} label={t("requests.justification")} helper={t("requests.justificationHelper")} maxLength={600} required />
              </ActionForm>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
