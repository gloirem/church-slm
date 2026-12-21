import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { GOVERNANCE_TABS, isAuditArea, isGovernanceTab, periodRange, type GovernanceTab } from "@/modules/governance/model";
import { loadAccess, loadAssets, loadAudit, loadCompliance, loadDocuments, loadMeetings, loadPrivacy, loadRisks } from "@/modules/governance/queries";
import { AssetsView, ComplianceView, RisksView } from "@/modules/governance/compliance-views";
import { DocumentsView, MeetingsView } from "@/modules/governance/records-views";
import { AccessView, AuditView, PrivacyView, type GovContext } from "@/modules/governance/views";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("governance.governance");
  return { title: t("title") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
const id = (value: string | string[] | undefined) => {
  const text = one(value);
  return text && UUID.test(text) ? text : null;
};
const isDate = (value: string | undefined): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));

/** Division 12, governance: documents, board and leadership meetings, roles and access, audit trail, personal data requests. */
export default async function GovernancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, g, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("governance.governance"), getTranslations("governance"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{g("preview")}</Notice>;
  await connection();
  if (!access.userId) return <NoAccess />;
  const reader = access.can("governance.view") || access.can("governance.manage") || access.can("governance.approve");
  const allowed = GOVERNANCE_TABS.filter((tab) =>
    tab === "documents" ? true : tab === "meetings" || tab === "compliance" || tab === "risks" ? reader : tab === "assets" ? reader || access.can("facilities.view") || access.can("facilities.manage") : tab === "access" ? access.can("access.view") : tab === "audit" ? access.can("audit.view") : access.can("privacy.manage"),
  );
  const requested: GovernanceTab = isGovernanceTab(query.tab) ? query.tab : "documents";
  const tab: GovernanceTab = allowed.includes(requested) ? requested : "documents";
  const today = todayIn(church.timeZone);
  const context: GovContext = { access, locale, timeZone: church.timeZone, today, formLabels };

  let body: React.ReactNode;
  if (tab === "documents") {
    const data = await loadDocuments(access, id(query.doc));
    body = data ? await DocumentsView({ context, data }) : <NoAccess />;
  } else if (tab === "meetings") {
    const data = await loadMeetings(access, id(query.meeting));
    body = data ? await MeetingsView({ context, data }) : <NoAccess />;
  } else if (tab === "compliance") {
    const data = await loadCompliance(access);
    body = data ? await ComplianceView({ context, data }) : <NoAccess />;
  } else if (tab === "risks") {
    const data = await loadRisks(access, id(query.risk));
    body = data ? await RisksView({ context, data }) : <NoAccess />;
  } else if (tab === "assets") {
    const data = await loadAssets(access, id(query.asset));
    body = data ? await AssetsView({ context, data }) : <NoAccess />;
  } else if (tab === "access") {
    const data = await loadAccess(access);
    body = data ? await AccessView({ context, data }) : <NoAccess />;
  } else if (tab === "audit") {
    const from = one(query.from);
    const to = one(query.to);
    const page = Number(one(query.page) ?? "1");
    const filters = {
      area: isAuditArea(query.area) ? query.area : null,
      actor: id(query.actor),
      from: isDate(from) ? from : periodRange("month", today).from,
      to: isDate(to) ? to : today,
      page: Number.isInteger(page) && page > 0 && page < 10000 ? page : 1,
    };
    if (filters.to < filters.from) filters.to = filters.from;
    const data = await loadAudit(access, filters);
    body = data ? await AuditView({ context, data, filters }) : <NoAccess />;
  } else {
    const data = await loadPrivacy(access, id(query.request));
    body = data ? await PrivacyView({ context, data, show: one(query.show) === "closed" ? "closed" : "open" }) : <NoAccess />;
  }

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {allowed.length > 1 && (
        <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
          {allowed.map((value) => (
            <Link key={value} href={`/app/governance?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-primary-600 text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
              {t(`tabs.${value}`)}
            </Link>
          ))}
        </nav>
      )}
      {body}
    </>
  );
}
