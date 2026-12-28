import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { dueJobs, findNeeds, isKind, isTab, lowParts, openRepairs, TABS, type Tab } from "@/modules/assets/model";
import { editsAssets, loadDepartments, loadNeedStates, loadRegister, seesAssets, seesNeeds } from "@/modules/assets/queries";
import { assetTexts } from "@/modules/assets/texts";
import { DashboardTab, FundsTab, MetersTab, Overview, PartsTab, RegisterTab, UpkeepTab, WorkList, type AssetView, type RegisterFilter } from "@/modules/assets/views";
import { getFormLabels, NoAccess, Panel } from "@/modules/cms/ui";
import { DEFAULT_THRESHOLDS, supplierState } from "@/modules/finance/model";
import { PrintButton } from "@/modules/finance/print-button";
import { loadAccountNames, loadBranchChoices, loadSupplierSchedule, loadThresholds } from "@/modules/finance/queries";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assets");
  return { title: t("title") };
}

/** Everything the church owns, and what keeps it working. */
export default async function AssetsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getFormLabels()]);
  const x = await assetTexts(locale);
  await connection();
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{x.t("preview")}</Notice>;
  if (!seesAssets(access)) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const text = (name: string) => (typeof query[name] === "string" ? query[name].slice(0, 100) : "");
  const allowed = TABS.filter((tab) => tab !== "funds" || seesNeeds(access));
  const tab: Tab = isTab(query.tab) && allowed.includes(query.tab) ? query.tab : "dashboard";
  const canEdit = editsAssets(access);
  const canSend = access.can("logistics.manage");
  const showsSchedule = canSend || access.can("finance.view");
  const [register, branches, departments, states, accounts, payments, thresholds] = await Promise.all([
    loadRegister(access), loadBranchChoices(access), tab === "register" ? loadDepartments(access) : [], tab === "funds" ? loadNeedStates(access) : [], tab === "funds" && canSend ? loadAccountNames(access) : [],
    seesNeeds(access) && showsSchedule ? loadSupplierSchedule(access) : [], tab === "funds" ? loadThresholds(access) : DEFAULT_THRESHOLDS,
  ]);
  const view: AssetView = { register, x, today, locale, formLabels, canEdit, canSend, branches };
  const counts: Partial<Record<Tab, number>> = {
    upkeep: dueJobs(register, today).filter((job) => job.status.tone === "late").length, work: openRepairs(register).length, parts: lowParts(register.parts).length,
    funds: findNeeds(register, today).length + register.needs.filter((need) => need.status === "proposed").length + payments.filter((payment) => supplierState(payment, today) === "toValidate").length,
  };
  const filter: RegisterFilter = { q: text("q"), kind: text("kind"), state: text("state"), branch: text("branch"), department: text("department") };
  const chosen = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
  return (
    <>
      <PageHeader
        title={x.t("title")}
        description={x.t("body")}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            {canEdit && <Link href="/app/assets/new" className={buttonClasses("primary")}>{x.t("new")}</Link>}
            {tab === "register" && register.assets.length > 0 && <a href={`/${locale}/app/assets/export?${chosen}`} className={buttonClasses("secondary")}>{x.t("export")}</a>}
            {tab === "register" && register.assets.length > 0 && <PrintButton label={x.t("print")} />}
          </div>
        }
      />
      {tab === "dashboard" && <Overview view={view} />}
      <nav aria-label={x.t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1 print:hidden">
        {allowed.map((value) => (
          <Link key={value} href={`/app/assets?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-brand text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {x.t(`tabs.${value}`)}
            {(counts[value] ?? 0) > 0 && <span className="ml-1.5 rounded-full bg-danger px-1.5 py-0.5 text-caption font-semibold text-white tabular-nums">{counts[value]}</span>}
          </Link>
        ))}
      </nav>
      {register.assets.length === 0 && tab === "dashboard" ? (
        <Panel title={x.t("start")} description={x.t("startBody")}>{canEdit && <Link href="/app/assets/new" className={buttonClasses("primary", "self-start")}>{x.t("new")}</Link>}</Panel>
      ) : tab === "dashboard" ? (
        <DashboardTab view={view} needs={allowed.includes("funds") ? counts.funds! : 0} />
      ) : tab === "register" ? (
        <RegisterTab view={view} filter={filter} departments={departments} church={church.name} />
      ) : tab === "upkeep" ? (
        <UpkeepTab view={view} kind={isKind(query.kind) ? query.kind : null} />
      ) : tab === "work" ? (
        <Panel title={x.t("tabs.work")} description={x.t("workBody")}><WorkList view={view} /></Panel>
      ) : tab === "meters" ? (
        <MetersTab view={view} />
      ) : tab === "parts" ? (
        <PartsTab view={view} />
      ) : (
        <FundsTab view={view} states={states} accounts={accounts} payments={payments} thresholds={thresholds} />
      )}
    </>
  );
}
