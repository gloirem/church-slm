import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/status-chip";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";
import { isWorshipTab, WORSHIP_TABS, type WorshipTab } from "@/modules/worship/model";
import { loadWorship, loadWorshipDepartments } from "@/modules/worship/queries";
import { LearnView, ProgrammesView, ProgrammeView, RehearsalsView, SongsView, SongView, tabButton } from "@/modules/worship/views";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("worship");
  return { title: t("title") };
}

/** The worship department at work: rehearsals and presence, songs to rehearse, the songs, the lists for the services. */
export default async function WorshipPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, m, labels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("worship"), getTranslations("ministries"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{m("preview")}</Notice>;
  await connection();
  const departments = await loadWorshipDepartments(access);
  const department = departments.find((row) => row.id === query.m) ?? departments[0];
  if (!department || (!department.rights.staff && !department.rights.approver)) return <NoAccess />;
  const today = todayIn(church.timeZone);
  const data = await loadWorship(access, department.id, today);
  if (!data) return <NoAccess />;
  const tab: WorshipTab = isWorshipTab(query.tab) ? query.tab : "rehearsals";
  const base = `/app/ministries/worship?m=${department.id}`;
  const view = { ministryId: department.id, rights: department.rights, data, today, locale, labels, base };
  const waiting = data.programmes.filter((row) => row.status === "submitted").length;
  return (
    <>
      <div className="print:hidden">
        <PageHeader title={t("title")} description={departments.length > 1 ? department.name : t("description")} actions={<Link href={`/app/ministries/${department.id}`} className={buttonClasses("secondary")}>{t("back")}</Link>} />
      </div>
      {departments.length > 1 && (
        <nav aria-label={t("choose")} className="flex flex-wrap gap-2 print:hidden">
          {departments.map((row) => <Link key={row.id} href={`/app/ministries/worship?m=${row.id}&tab=${tab}`} aria-current={row.id === department.id ? "page" : undefined} className={tabButton(row.id === department.id)}>{row.name}</Link>)}
        </nav>
      )}
      <nav aria-label={t("tabsLabel")} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap print:hidden">
        {WORSHIP_TABS.map((value) => (
          <Link key={value} href={`${base}&tab=${value}`} aria-current={value === tab ? "page" : undefined} className={tabButton(value === tab)}>
            {t(`tabs.${value}`)}
            {value === "programmes" && waiting > 0 && department.rights.approver && <Badge tone="warning">{waiting}</Badge>}
          </Link>
        ))}
      </nav>
      {tab === "rehearsals" && <RehearsalsView {...view} />}
      {tab === "learn" && <LearnView {...view} />}
      {tab === "songs" && (typeof query.song === "string" ? <SongView {...view} songId={query.song} /> : <SongsView {...view} query={typeof query.q === "string" ? query.q.slice(0, 80) : ""} />)}
      {tab === "programmes" && (typeof query.programme === "string" ? <ProgrammeView {...view} programmeId={query.programme} /> : <ProgrammesView {...view} />)}
    </>
  );
}
