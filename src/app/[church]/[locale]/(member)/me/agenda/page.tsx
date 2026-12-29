import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { CalendarPanel } from "@/modules/planning/calendar-panel";
import { loadCalendars } from "@/modules/planning/queries";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("planning.sharedWithMe");
  return { title: t("title") };
}

/** The agendas a pastor shares with me, as far as they chose to show them. */
export default async function SharedAgendaPage() {
  const [church, locale, t, formLabels] = await Promise.all([getCurrentChurch(), getCurrentLocale(), getTranslations("planning.sharedWithMe"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const today = todayIn(church.timeZone);
  const from = new Date(`${today}T00:00:00Z`).toISOString();
  const { calendars } = await loadCalendars(access, from, new Date(Date.parse(from) + 21 * 86_400_000).toISOString());
  const shared = calendars.filter((calendar) => !calendar.mine);
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      {shared.length === 0 && <EmptyState title={t("none")} description={t("noneBody")} />}
      {shared.map((calendar) => <CalendarPanel key={calendar.ownerId} calendar={calendar} locale={locale} timeZone={church.timeZone} today={today} formLabels={formLabels} />)}
    </>
  );
}
