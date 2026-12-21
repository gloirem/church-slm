import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { COMMS_TABS, isCommsTab, type CommsTab } from "@/modules/comms/model";
import { loadComms } from "@/modules/comms/queries";
import { ApprovalsView, ConsentsView, MessagesView, OverviewView, SettingsView, TemplatesView, type CommsView } from "@/modules/comms/views";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("comms");
  return { title: t("title") };
}

/** Communications: messages with approval, templates, consents, delivery results and settings. */
export default async function CommunicationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("comms"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId) return <NoAccess />;
  const staff = access.can("comms.view") || access.can("comms.send") || access.can("comms.approve") || access.can("comms.manage");
  const allowed = COMMS_TABS.filter((tab) =>
    tab === "messages" ? true : tab === "approvals" ? access.can("comms.approve") : tab === "consents" ? access.can("comms.manage") : staff,
  );
  const requested: CommsTab = isCommsTab(query.tab) ? query.tab : staff ? "overview" : "messages";
  const tab: CommsTab = allowed.includes(requested) ? requested : allowed[0];
  const data = await loadComms(access, tab, { personQuery: typeof query.pq === "string" ? query.pq : "" });
  if (!data) return <NoAccess />;
  const context: CommsView = { access, data, locale, timeZone: church.timeZone, formLabels, query };
  const views: Record<CommsTab, (context: CommsView) => Promise<React.ReactNode>> = {
    overview: OverviewView, messages: MessagesView, approvals: ApprovalsView, templates: TemplatesView, consents: ConsentsView, settings: SettingsView,
  };
  const View = views[tab];
  return (
    <>
      <PageHeader title={t("title")} description={staff ? t("description") : t("leaderDescription")} />
      {allowed.length > 1 && (
        <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
          {allowed.map((value) => (
            <Link key={value} href={`/app/communications?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-primary-600 text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
              {t(`tabs.${value}`)}
            </Link>
          ))}
        </nav>
      )}
      {await View(context)}
    </>
  );
}
