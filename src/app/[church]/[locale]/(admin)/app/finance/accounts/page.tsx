import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { formatLongDate, formatMoney, formatNumber, formatShortDate } from "@/lib/format";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { ActionForm } from "@/modules/cms/action-form";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { createAccount, removeRate, renameAccount, saveRate } from "@/modules/finance/desk-actions";
import { ACCOUNT_KINDS, CURRENCIES, isEntryStatus } from "@/modules/finance/model";
import { FinanceNav } from "@/modules/finance/nav";
import { loadAccountMovements, loadAccountsOverview, loadBranchChoices, loadRates } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("finance.accountsPage");
  return { title: t("title") };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ["cash", "bank", "mobile_money", "project"] as const;

/** Every cash box in dollars and francs, one cash box with its movements, and the exchange rate by period. */
export default async function FinanceAccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, shared, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("finance.accountsPage"), getTranslations("finance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.can("finance.view")) return <NoAccess />;
  if (!access.connected) return <Notice tone="info">{shared("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const read = (value: unknown, otherwise: string) => (typeof value === "string" && DATE.test(value) ? value : otherwise);
  const to = read(query.to, today);
  const from = read(query.from, `${to.slice(0, 4)}-01-01`);
  const currency = CURRENCIES.find((value) => value === query.m);
  const canManage = access.can("finance.manage");
  const [accounts, rates, branches] = await Promise.all([loadAccountsOverview(access, from, to), loadRates(access), canManage ? loadBranchChoices(access) : []]);
  const account = accounts.find((row) => row.id === query.c);
  const movements = account ? await loadAccountMovements(access, account.id, from, to, currency) : { rows: [], total: 0 };
  const usd = (value: number) => formatMoney(Number(value), "USD", locale);
  const cdf = (value: number) => formatMoney(Number(value), "CDF", locale);
  const rate = rates.find((row) => row.effective_on <= to) ?? rates.at(-1);
  const inForce = rates.find((row) => row.effective_on <= today) ?? rates.at(-1);
  const sum = (key: "balance_usd" | "balance_cdf" | "in_usd" | "out_usd" | "in_cdf" | "out_cdf") => accounts.reduce((total, row) => total + Number(row[key]), 0);
  const link = (change: Record<string, string | undefined>) => {
    const next = Object.entries({ c: account?.id, from, to, m: currency, ...change }).filter((entry): entry is [string, string] => Boolean(entry[1]));
    return `/app/finance/accounts?${new URLSearchParams(next)}`;
  };
  const side = (label: string, balance: string, came: string, went: string) => (
    <div className="flex min-w-0 flex-col gap-1 rounded-md bg-neutral-100 p-4">
      <p className="text-caption font-semibold text-neutral-600">{label}</p>
      <p className="font-display text-h3 font-semibold text-neutral-900 tabular-nums">{balance}</p>
      <p className="flex flex-wrap gap-x-4 text-body-sm text-neutral-700 tabular-nums">
        <span>{t("came")} + {came}</span>
        <span>{t("went")} − {went}</span>
      </p>
    </div>
  );
  const sides = (row: { balance_usd: number; balance_cdf: number; in_usd: number; out_usd: number; in_cdf: number; out_cdf: number }) => (
    <div className="grid gap-3 sm:grid-cols-2">
      {side(t("usd"), usd(row.balance_usd), usd(row.in_usd), usd(row.out_usd))}
      {side(t("cdf"), cdf(row.balance_cdf), cdf(row.in_cdf), cdf(row.out_cdf))}
    </div>
  );
  const all = { balance_usd: sum("balance_usd"), balance_cdf: sum("balance_cdf"), in_usd: sum("in_usd"), out_usd: sum("out_usd"), in_cdf: sum("in_cdf"), out_cdf: sum("out_cdf") };
  const tone = { pending: "warning", validated: "success", rejected: "danger" } as const;

  return (
    <>
      <PageHeader title={account ? account.name : t("title")} description={account ? (account.description ?? undefined) : t("body")} />
      <FinanceNav current="accounts" access={access} />
      <form method="get" className="flex flex-wrap items-end gap-3">
        {account && <input type="hidden" name="c" value={account.id} />}
        <Input id="from" name="from" type="date" label={t("from")} defaultValue={from} max={today} />
        <Input id="to" name="to" type="date" label={t("to")} defaultValue={to} max={today} />
        <button type="submit" className={buttonClasses("primary")}>{t("apply")}</button>
        {account && (
          <Link href={link({ c: undefined, m: undefined })} className={buttonClasses("secondary")}>{t("back")}</Link>
        )}
      </form>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        <div className="flex flex-col gap-6">
          {account ? (
            <>
              <Panel title={t("balance", { date: formatLongDate(to, locale, "UTC") })}>
                {sides(account)}
                {canManage && (
                  <details>
                    <summary className="cursor-pointer py-2 text-body-sm font-semibold text-link">{t("edit")}</summary>
                    <ActionForm action={renameAccount.bind(null, account.id)} labels={formLabels} submitLabel={t("save")} connected>
                      <Input id="rename" name="name" label={t("name")} defaultValue={account.name} maxLength={120} required autoComplete="off" />
                      <Input id="reuse" name="description" label={t("use")} defaultValue={account.description ?? ""} maxLength={300} autoComplete="off" />
                    </ActionForm>
                  </details>
                )}
              </Panel>
              <Panel title={t("movements")}>
                <nav aria-label={t("filter")} className="flex flex-wrap gap-2">
                  {[undefined, ...CURRENCIES].map((value) => (
                    <Link key={value ?? "all"} href={link({ m: value })} aria-current={value === currency ? "page" : undefined} className={buttonClasses(value === currency ? "primary" : "secondary", "min-h-9 px-3 py-1 text-body-sm")}>
                      {value === undefined ? t("all") : value === "USD" ? t("usd") : t("cdf")}
                    </Link>
                  ))}
                </nav>
                {movements.rows.length === 0 ? (
                  <p className="text-body-sm text-neutral-600">{t("noMovement")}</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-neutral-200">
                    {movements.rows.map((entry) => {
                      const status = isEntryStatus(entry.status) ? entry.status : "pending";
                      return (
                        <li key={entry.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="text-body-sm font-medium text-neutral-900">{entry.category}</p>
                            {entry.note && <p className="text-caption break-words text-neutral-600">{entry.note}</p>}
                            <p className="text-caption text-neutral-600 tabular-nums">{formatShortDate(entry.entry_date, locale, "UTC")}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className={`text-body-sm font-semibold tabular-nums ${entry.direction === "in" ? "text-success-ink" : "text-danger-ink"}`}>
                              {entry.direction === "in" ? "+ " : "− "}
                              {entry.currency === "CDF" ? cdf(entry.amount) : usd(entry.amount)}
                            </p>
                            {status !== "validated" && <Badge tone={tone[status]}>{shared(`status.${status}`)}</Badge>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {movements.total > movements.rows.length && <p className="text-body-sm text-neutral-600">{t("shown", { shown: movements.rows.length, total: movements.total })}</p>}
              </Panel>
            </>
          ) : (
            <>
              {accounts.length > 1 && (
                <Panel title={t("totals")} description={t("balance", { date: formatLongDate(to, locale, "UTC") })}>
                  {sides(all)}
                  {rate && <p className="text-body-sm text-neutral-700">{t("equivalent", { amount: usd(all.balance_usd + all.balance_cdf / rate.cdf_per_usd) })}</p>}
                </Panel>
              )}
              {accounts.map((row) => (
                <Panel key={row.id} title={row.name} description={row.description ?? undefined}>
                  {sides(row)}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Badge>{t(`kinds.${KINDS.find((kind) => kind === row.kind) ?? "cash"}`)}</Badge>
                    <Link href={link({ c: row.id })} className={buttonClasses("secondary")}>{t("open")}</Link>
                  </div>
                </Panel>
              ))}
            </>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Panel title={t("rates")} description={t("ratesBody")}>
            {rates.length === 0 ? (
              <p className="text-body-sm text-neutral-600">{t("noRates")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-neutral-200">
                {rates.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div>
                      <p className="text-body font-semibold text-neutral-900 tabular-nums">{t("value", { rate: formatNumber(row.cdf_per_usd, locale) })}</p>
                      <p className="text-body-sm text-neutral-600">{t("since", { date: formatLongDate(row.effective_on, locale, "UTC") })}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {row.id === inForce?.id && <Badge tone="success">{t("current")}</Badge>}
                      {canManage && rates.length > 1 && <ActionForm action={removeRate.bind(null, row.id)} labels={formLabels} submitLabel={t("removeRate")} variant="secondary" connected quiet confirm={t("removeConfirm")} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {canManage && (
              <ActionForm action={saveRate} labels={formLabels} submitLabel={t("addRate")} connected resetOnSuccess className="border-t border-neutral-200 pt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input id="effective_on" name="effective_on" type="date" label={t("rateFrom")} defaultValue={today} required />
                  <Input id="cdf_per_usd" name="cdf_per_usd" inputMode="decimal" label={t("ratePerUsd")} required autoComplete="off" />
                </div>
              </ActionForm>
            )}
          </Panel>
          {canManage && branches.length > 0 && !account && (
            <Panel title={t("new")} description={t("newBody")}>
              <ActionForm action={createAccount} labels={formLabels} submitLabel={t("create")} connected resetOnSuccess>
                <Input id="name" name="name" label={t("name")} maxLength={120} required autoComplete="off" />
                <Input id="description" name="description" label={t("use")} maxLength={300} autoComplete="off" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select id="kind" name="kind" label={t("kind")} defaultValue="cash">
                    {ACCOUNT_KINDS.map((kind) => (
                      <option key={kind} value={kind}>{t(`kinds.${kind}`)}</option>
                    ))}
                  </Select>
                  <Select id="branch_id" name="branch_id" label={t("branch")} defaultValue={branches[0]?.id}>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>{branch.name}</option>
                    ))}
                  </Select>
                  <Input id="usd" name="usd" inputMode="decimal" label={t("openUsd")} placeholder="0" autoComplete="off" />
                  <Input id="cdf" name="cdf" inputMode="decimal" label={t("openCdf")} placeholder="0" autoComplete="off" />
                </div>
              </ActionForm>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
