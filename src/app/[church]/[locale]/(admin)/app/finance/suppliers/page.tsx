import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { formatLongDate, formatMoney } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { saveSupplierPayment, sendSupplierPayment, setSupplierPaymentAside } from "@/modules/finance/desk-actions";
import { CURRENCIES, RUBRICS, SUPPLIER_NOTICE_DAYS, supplierPurchases, supplierState, type SupplierPayment } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccountNames, loadBranchChoices, loadSupplierSchedule } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance.suppliersPage");
  return { title: t("title") };
}

/** What the church owes its suppliers, date by date. Logistics validates each payment and sends it to finance. */
export default async function FinanceSuppliersPage() {
  const [church, locale, t, shared, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("finance.suppliersPage"), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  const canValidate = access.can("logistics.manage");
  if (!access.can("finance.view") && !canValidate) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{shared("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const canEdit = canValidate || access.can("finance.manage");
  const [payments, accounts, branches] = await Promise.all([loadSupplierSchedule(access), canValidate ? loadAccountNames(access) : [], canEdit ? loadBranchChoices(access) : []]);
  const purchases = supplierPurchases(payments);
  const money = (amount: number, currency: string) => formatMoney(amount, currency === "CDF" ? "CDF" : "USD", locale);
  const day = (date: string) => formatLongDate(date, locale, "UTC");
  const before = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - SUPPLIER_NOTICE_DAYS * 86400000).toISOString().slice(0, 10);
  const tone = { upcoming: "neutral", toValidate: "warning", sent: "info", paid: "success", refused: "danger", setAside: "neutral" } as const;
  const fields = (payment: SupplierPayment | null) => {
    const key = payment?.id ?? "new";
    return (
      <>
        <Input id={`purchase_${key}`} name="purchase" label={t("purchase")} defaultValue={payment?.purchase ?? ""} maxLength={120} required autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input id={`supplier_${key}`} name="supplier" label={t("supplier")} defaultValue={payment?.supplier ?? ""} maxLength={120} required autoComplete="off" />
          <Input id={`label_${key}`} name="label" label={t("label")} defaultValue={payment?.label ?? ""} maxLength={80} required autoComplete="off" />
          <Input id={`due_${key}`} name="due_on" type="date" label={t("dueOn")} defaultValue={payment?.due_on ?? ""} required />
          <Select id={`rubric_${key}`} name="rubric" label={shared("record.rubric")} defaultValue={payment?.rubric ?? "logis"}>
            {RUBRICS.map((rubric) => (
              <option key={rubric} value={rubric}>{shared(`rubrics.${rubric}`)}</option>
            ))}
          </Select>
          <Input id={`amount_${key}`} name="amount" inputMode="decimal" label={shared("record.amount")} defaultValue={payment ? String(payment.amount) : ""} required autoComplete="off" />
          <Select id={`currency_${key}`} name="currency" label={shared("record.currency")} defaultValue={payment?.currency ?? "USD"}>
            {CURRENCIES.map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </Select>
        </div>
      </>
    );
  };

  return (
    <>
      <PageHeader title={t("title")} description={t("body")} />
      <FinanceNav current="suppliers" access={access} />
      {!canValidate && payments.length > 0 && <Notice tone="info">{t("whoValidates")}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-6">
          {purchases.length === 0 && (
            <Panel>
              <p className="text-body-sm text-neutral-600">{t("none")}</p>
            </Panel>
          )}
          {purchases.map((row) => (
            <Panel
              key={`${row.purchase}${row.currency}`}
              title={row.purchase}
              description={t("summary", { supplier: row.supplier, total: money(row.total, row.currency), paid: money(row.paid, row.currency), left: money(row.left, row.currency) })}
            >
              <ul className="flex flex-col divide-y divide-neutral-200">
                {row.payments.map((payment) => {
                  const state = supplierState(payment, today);
                  const waiting = state === "toValidate" || state === "upcoming";
                  return (
                    <li key={payment.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                        <div className="min-w-0">
                          <p className="text-body font-semibold text-neutral-900">{payment.label}</p>
                          <p className="text-body-sm text-neutral-600">
                            {t("due", { date: day(payment.due_on) })}
                            {waiting && payment.due_on < today && <strong className="text-danger-ink"> · {t("late")}</strong>}
                          </p>
                        </div>
                        <div className="sm:text-right">
                          <p className="text-body font-semibold text-neutral-900 tabular-nums">{money(payment.amount, payment.currency)}</p>
                          <Badge tone={tone[state]}>{[t(`states.${state}`), payment.request_reference].filter(Boolean).join(" · ")}</Badge>
                        </div>
                      </div>
                      {state === "upcoming" && <p className="text-caption text-neutral-600">{t("upcomingNote", { date: day(before(payment.due_on)) })}</p>}
                      {state === "refused" && <p className="text-body-sm text-neutral-700">{t("refusedNote")}</p>}
                      {payment.set_aside_reason && <p className="text-body-sm text-neutral-700">{t("setAsideFor", { reason: payment.set_aside_reason })}</p>}
                      {state === "toValidate" && canValidate && accounts.length > 0 && (
                        <ActionForm
                          action={sendSupplierPayment.bind(null, payment.id)}
                          labels={formLabels}
                          submitLabel={t("send")}
                          connected
                          quiet
                          confirm={t("sendConfirm", { amount: money(payment.amount, payment.currency) })}
                        >
                          <Select id={`account_${payment.id}`} name="account_id" label={t("account")} defaultValue={accounts[0]?.id}>
                            {accounts.map((account) => (
                              <option key={account.id} value={account.id}>{account.name}</option>
                            ))}
                          </Select>
                        </ActionForm>
                      )}
                      {state === "setAside" && canValidate && <ActionForm action={setSupplierPaymentAside.bind(null, payment.id, true)} labels={formLabels} submitLabel={t("bringBack")} variant="secondary" connected quiet />}
                      {waiting && canEdit && (
                        <div className="flex flex-wrap gap-x-6">
                          <details className="open:w-full">
                            <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("edit")}</summary>
                            <ActionForm action={saveSupplierPayment.bind(null, payment.id)} labels={formLabels} submitLabel={t("save")} connected>
                              {fields(payment)}
                            </ActionForm>
                          </details>
                          {canValidate && (
                            <details className="open:w-full">
                              <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("setAside")}</summary>
                              <ActionForm action={setSupplierPaymentAside.bind(null, payment.id, false)} labels={formLabels} submitLabel={t("setAside")} variant="secondary" connected quiet>
                                <Input id={`reason_${payment.id}`} name="reason" label={t("reason")} maxLength={300} required autoComplete="off" />
                              </ActionForm>
                            </details>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
        </div>
        {canEdit && branches.length > 0 && (
          <Panel title={t("new")} description={t("newBody")}>
            <ActionForm action={saveSupplierPayment.bind(null, null)} labels={formLabels} submitLabel={t("add")} connected resetOnSuccess>
              {fields(null)}
              <Select id="branch_id" name="branch_id" label={t("branch")} defaultValue={branches[0]?.id}>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </Select>
            </ActionForm>
          </Panel>
        )}
      </div>
    </>
  );
}
