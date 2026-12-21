import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { EVENTS_TABS, isEventsTab, type EventsTab } from "@/modules/events/model";
import { loadEvents } from "@/modules/events/queries";
import { ApprovalsView, EventsListView, OverviewView, SettingsView, type EventsView } from "@/modules/events/views";
import { getMembersAccess } from "@/modules/members/access";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("events");
  return { title: t("title") };
}

/** Events: planning, approval, registrations and the door, one event at a time below. */
export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("events"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  if (!access.userId) return <NoAccess />;
  const staff = access.can("events.view") || access.can("events.manage") || access.can("events.approve") || access.can("events.checkin");
  const allowed = EVENTS_TABS.filter((tab) =>
    tab === "events" ? true : tab === "approvals" ? access.can("events.approve") : tab === "settings" ? access.can("events.manage") : staff,
  );
  const requested: EventsTab = isEventsTab(query.tab) ? query.tab : staff ? "overview" : "events";
  const tab: EventsTab = allowed.includes(requested) ? requested : allowed[0];
  const data = await loadEvents(access, tab);
  if (!data) return <NoAccess />;
  const context: EventsView = { access, data, locale, timeZone: church.timeZone, formLabels };
  const views: Record<EventsTab, (context: EventsView) => Promise<React.ReactNode>> = {
    overview: OverviewView, events: EventsListView, approvals: ApprovalsView, settings: SettingsView,
  };
  const View = views[tab];
  return (
    <>
      <PageHeader title={t("title")} description={staff ? t("description") : t("leaderDescription")} />
      {allowed.length > 1 && (
        <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
          {allowed.map((value) => (
            <Link key={value} href={`/app/events?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-primary-600 text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
              {t(`tabs.${value}`)}
            </Link>
          ))}
        </nav>
      )}
      {await View(context)}
    </>
  );
}
