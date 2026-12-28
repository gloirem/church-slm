import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { decideEntry } from "@/modules/finance/actions";
import { isEntryStatus, isRubric, PAGE_SIZE } from "@/modules/finance/model";
import { loadAccounts, loadEntries } from "@/modules/finance/queries";
import { cancelEntry } from "@/modules/finance/detail-actions";
import { ExplainForm } from "@/modules/finance/parts";
import { FinanceNav } from "@/modules/finance/nav";
import { paymentLabel } from "@/modules/finance/payment-fields";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance");
  return { title: t("entries.title") };
}

/** The journal: every entry, newest first, with search and filters. Entries waiting for validation are decided here. */
export default async function FinanceEntriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
  const filter = {
    q: one(query.q)?.slice(0, 80),
    direction: one(query.direction) === "in" ? ("in" as const) : one(query.direction) === "out" ? ("out" as const) : undefined,
    accountId: UUID_SCHEMA.safeParse(one(query.account)).success ? one(query.account) : undefined,
    status: isEntryStatus(one(query.status)) ? (one(query.status) as "pending" | "validated" | "rejected") : undefined,
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(one(query.month) ?? "") ? one(query.month) : undefined,
    page: Math.max(1, Math.min(10000, Number(one(query.page)) || 1)),
  };
  const [accounts, { rows, total }] = await Promise.all([loadAccounts(access), loadEntries(access, filter)]);
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canDecide = access.can("finance.validate");
  const link = (page: number) => {
    const params = new URLSearchParams();
    if (filter.q) params.set("q", filter.q);
    if (filter.direction) params.set("direction", filter.direction);
    if (filter.accountId) params.set("account", filter.accountId);
    if (filter.status) params.set("status", filter.status);
    if (filter.month) params.set("month", filter.month);
    if (page > 1) params.set("page", String(page));
    const text = params.toString();
    return `/app/finance/entries${text ? `?${text}` : ""}`;
  };
  const tone = { pending: "warning", validated: "success", rejected: "danger" } as const;
  const paid = new Map<string, string | null>();
  for (const row of rows) paid.set(row.id, await paymentLabel(row));

  return (
    <>
      <PageHeader
        title={t("entries.title")}
        description={t("entries.count", { count: total })}
      />
      <FinanceNav current="entries" access={access} />
      <Panel>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <Input id="q" name="q" type="search" label={t("entries.search")} defaultValue={filter.q ?? ""} maxLength={80} autoComplete="off" />
          <Select id="direction" name="direction" label={t("entries.direction")} defaultValue={filter.direction ?? ""}>
            <option value="">{t("entries.all")}</option>
            <option value="in">{t("income")}</option>
            <option value="out">{t("expense")}</option>
          </Select>
          <Select id="account" name="account" label={t("record.account")} defaultValue={filter.accountId ?? ""}>
            <option value="">{t("entries.all")}</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </Select>
          <Select id="status" name="status" label={t("entries.status")} defaultValue={filter.status ?? ""}>
            <option value="">{t("entries.all")}</option>
            <option value="pending">{t("status.pending")}</option>
            <option value="validated">{t("status.validated")}</option>
            <option value="rejected">{t("status.rejected")}</option>
          </Select>
          <Input id="month" name="month" type="month" label={t("entries.month")} defaultValue={filter.month ?? ""} />
          <button type="submit" className={buttonClasses("primary")}>
            {t("entries.apply")}
          </button>
        </form>
        {rows.length === 0 ? (
          <p className="text-body-sm text-neutral-600">{t("entries.none")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-body-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-caption tracking-wide text-neutral-600 uppercase">
                  <th className="py-2 pr-3 font-medium">{t("entries.date")}</th>
                  <th className="px-3 py-2 font-medium">{t("entries.what")}</th>
                  <th className="px-3 py-2 font-medium">{t("record.account")}</th>
                  <th className="px-3 py-2 text-right font-medium">{t("record.amount")}</th>
                  <th className="py-2 pl-3 font-medium">{t("entries.status")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => {
                  const status = isEntryStatus(entry.status) ? entry.status : "pending";
                  return (
                    <tr key={entry.id} className="border-b border-neutral-200 align-top last:border-0">
                      <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{formatShortDate(entry.entry_date, locale, "UTC")}</td>
                      <td className="max-w-md px-3 py-2.5">
                        <span className="font-medium text-neutral-900">{entry.category}</span>
                        {entry.rubric && isRubric(entry.rubric) && <span className="text-neutral-600"> · {t(`rubrics.${entry.rubric}`)}</span>}
                        {entry.unjustified && (
                          <span className="ml-2">
                            <Badge tone="warning">{t("entries.unjustified")}</Badge>
                          </span>
                        )}
                        {entry.note && <span className="block text-caption text-neutral-600">{entry.note}</span>}
                        {(paid.get(entry.id) || entry.receipt_number) && <span className="block text-caption text-neutral-600">{[paid.get(entry.id), entry.receipt_number ? t("entries.receiptNumber", { number: entry.receipt_number }) : null, entry.person_id ? t("entries.namedGift") : null].filter(Boolean).join(" · ")}</span>}
                        {entry.explained_on && <span className="block text-caption text-neutral-600">{t("explain.by", { name: entry.explained_by ?? "—", date: formatShortDate(entry.explained_on, locale, "UTC") })}</span>}
                        {entry.unjustified && status === "validated" && (canDecide || access.can("finance.manage")) && <ExplainForm id={entry.id} rubric={entry.rubric} labels={formLabels} />}
                        {status === "pending" && entry.entered_by === access.userId && !entry.collection_id && access.can("finance.enter") && (
                          <span className="mt-2 block">
                            <span className="block text-caption text-neutral-600">{t("entries.yours")}</span>
                            <ActionForm action={cancelEntry.bind(null, entry.id)} labels={formLabels} submitLabel={t("entries.takeBack")} variant="ghost" connected quiet confirm={t("entries.takeBackConfirm")} />
                          </span>
                        )}
                        {status === "pending" && canDecide && entry.entered_by !== access.userId && (
                          <span className="mt-2 flex flex-wrap items-start gap-2">
                            <ActionForm action={decideEntry.bind(null, entry.id, "validated")} labels={formLabels} submitLabel={t("entries.validate")} variant="secondary" connected quiet />
                            <details>
                              <summary className="cursor-pointer py-2 text-caption font-semibold text-neutral-700">{t("entries.reject")}</summary>
                              <ActionForm action={decideEntry.bind(null, entry.id, "rejected")} labels={formLabels} submitLabel={t("entries.rejectConfirm")} variant="danger" connected quiet>
                                <Input id={`r_${entry.id}`} name="reason" label={t("entries.reason")} maxLength={300} required autoComplete="off" />
                              </ActionForm>
                            </details>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-700">{accountName.get(entry.account_id) ?? "—"}</td>
                      <td className={`px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums ${entry.direction === "in" ? "text-success-ink" : "text-danger-ink"}`}>
                        {entry.direction === "in" ? "+" : "−"}
                        {formatMoney(Number(entry.amount), entry.currency === "CDF" ? "CDF" : "USD", locale)}
                      </td>
                      <td className="py-2.5 pl-3">
                        <Badge tone={tone[status]}>{t(`status.${status}`)}</Badge>
                        <span className="block text-caption text-neutral-600">{entry.entered_by_name ?? (entry.source === "import" ? t("entries.imported") : "")}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 text-body-sm text-neutral-600">
          <span>{t("entries.page", { page: formatNumber(filter.page, locale), pages: formatNumber(pages, locale) })}</span>
          <span className="flex gap-2">
            {filter.page > 1 && (
              <Link href={link(filter.page - 1)} className={buttonClasses("secondary", "min-h-9 px-3 py-1")}>
                {t("entries.previous")}
              </Link>
            )}
            {filter.page < pages && (
              <Link href={link(filter.page + 1)} className={buttonClasses("secondary", "min-h-9 px-3 py-1")}>
                {t("entries.next")}
              </Link>
            )}
          </span>
        </div>
      </Panel>
    </>
  );
}
