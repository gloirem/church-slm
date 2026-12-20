import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getFormLabels, NoAccess } from "@/modules/cms/ui";
import { ACADEMY_TABS, isAcademyTab, type AcademyTab } from "@/modules/academy/model";
import { loadAcademy } from "@/modules/academy/queries";
import {
  ApplicationsView,
  CatalogueView,
  CertificatesView,
  ClassesView,
  FinanceView,
  InstructorsView,
  OverviewView,
  SettingsView,
  StudentsView,
  type AcademyView,
} from "@/modules/academy/views-admin";
import { getMembersAccess } from "@/modules/members/access";
import { todayIn } from "@/modules/reading/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("academy");
  return { title: t("title") };
}

/** Church Academy: catalogue, students, instructors, classes, fees, certificates. */
export default async function AcademyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [query, church, locale, t, formLabels] = await Promise.all([searchParams, getCurrentChurch(), getCurrentLocale(), getTranslations("academy"), getFormLabels()]);
  const access = await getMembersAccess(church.slug);
  if (!access.connected) return <Notice tone="info">{t("preview")}</Notice>;
  await connection();
  const staff = access.can("academy.view") || access.can("academy.manage") || access.can("academy.finance") || access.can("academy.certify");
  if (!staff) {
    return (
      <>
        <NoAccess />
        <p className="text-body-sm"><Link href="/me/academy" className="font-medium text-primary-700 hover:underline">{t("myAcademyLink")}</Link></p>
      </>
    );
  }
  const allowed = ACADEMY_TABS.filter((tab) =>
    tab === "finance" ? access.can("academy.finance") : tab === "certificates" ? access.can("academy.certify") || access.can("academy.view") : tab === "settings" ? access.can("academy.manage") : true,
  );
  const requested: AcademyTab = isAcademyTab(query.tab) ? query.tab : "overview";
  const tab: AcademyTab = allowed.includes(requested) ? requested : "overview";
  const data = await loadAcademy(access, tab, { personQuery: typeof query.pq === "string" ? query.pq : "", studentQuery: typeof query.sq === "string" ? query.sq : "" });
  if (!data) return <NoAccess />;
  const context: AcademyView = { access, data, locale, today: todayIn(church.timeZone), formLabels, query };
  const views: Record<AcademyTab, (context: AcademyView) => Promise<React.ReactNode>> = {
    overview: OverviewView,
    catalogue: CatalogueView,
    students: StudentsView,
    applications: ApplicationsView,
    instructors: InstructorsView,
    classes: ClassesView,
    finance: FinanceView,
    certificates: CertificatesView,
    settings: SettingsView,
  };
  const View = views[tab];
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <nav aria-label={t("tabsLabel")} className="-mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
        {allowed.map((value) => (
          <Link key={value} href={`/app/academy?tab=${value}`} aria-current={value === tab ? "page" : undefined} className={`shrink-0 border-b-2 px-3 py-2 text-body-sm font-medium whitespace-nowrap ${value === tab ? "border-primary-600 text-neutral-900" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
            {t(`tabs.${value}`)}
          </Link>
        ))}
      </nav>
      {await View(context)}
      <p className="text-caption text-neutral-600">{t("publicLinks")} <Link href="/academy" className="text-primary-700">/academy</Link> · <Link href="/academy/verify" className="text-primary-700">/academy/verify</Link></p>
    </>
  );
}
