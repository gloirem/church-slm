import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { GOV_TABS, isAuditArea, isGovTab, isPeriod, periodRange, type GovTab } from "@/modules/governance/model";
import { loadAccess, loadAudit, loadDashboard, loadPrivacy } from "@/modules/governance/queries";
import { AccessView, AuditView, OverviewView, PrivacyView, type GovContext } from "@/modules/governance/views";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("governance");
  return { title: t("title") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
const isDate = (value: string | undefined): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));

/** Division 12: the leadership dashboard and the governance tools (roles, audit trail, data-protection requests). */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("governance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId) return <NoAccess />;
  const allowed = GOV_TABS.filter((tab) =>
    tab === "overview" ? true : tab === "access" ? access.can("access.view") : tab === "audit" ? access.can("audit.view") : access.can("privacy.manage"),
  );
  const requested: GovTab = isGovTab(query.tab) ? query.tab : "overview";
  const tab: GovTab = allowed.includes(requested) ? requested : "overview";
  const today = todayIn(church.timeZone);
  const context: GovContext = { access, locale, timeZone: church.timeZone, today, formLabels };

  let body: React.ReactNode;
  if (tab === "overview") {
    const period = isPeriod(query.period) ? query.period : "12m";
    const branch = one(query.branch);
    const branchId = branch && UUID.test(branch) ? branch : null;
    const range = periodRange(period, today);
    const data = await loadDashboard(access, branchId, range.from, range.to);
    body = data ? await OverviewView({ context, data, period, branchId }) : <Notice tone="error">{t("failed")}</Notice>;
  } else if (tab === "access") {
    const data = await loadAccess(access);
    body = data ? await AccessView({ context, data }) : <NoAccess />;
  } else if (tab === "audit") {
    const from = one(query.from);
    const to = one(query.to);
    const page = Number(one(query.page) ?? "1");
    const actor = one(query.actor);
    const filters = {
      area: isAuditArea(query.area) ? query.area : null,
      actor: actor && UUID.test(actor) ? actor : null,
      from: isDate(from) ? from : periodRange("month", today).from,
      to: isDate(to) ? to : today,
      page: Number.isInteger(page) && page > 0 && page < 10000 ? page : 1,
    };
    if (filters.to < filters.from) filters.to = filters.from;
    const data = await loadAudit(access, filters);
    body = data ? await AuditView({ context, data, filters }) : <NoAccess />;
  } else {
    const request = one(query.request);
    const data = await loadPrivacy(access, request && UUID.test(request) ? request : null);
    body = data ? await PrivacyView({ context, data, show: one(query.show) === "closed" ? "closed" : "open" }) : <NoAccess />;
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {allowed.length > 1 && (
        <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
          {allowed.map((value) => (
            <Link key={value} href={`/app/reports?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-primary-600 text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
              {t(`tabs.${value}`)}
            </Link>
          ))}
        </nav>
      )}
      {body}
    </>
  );
}
