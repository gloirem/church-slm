import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { getCmsAccess } from "@/modules/cms/access";
import { COLLECTION_KEYS, WEBSITE_AREAS, websiteHref } from "@/modules/cms/areas";
import { COLLECTIONS } from "@/modules/cms/collections";
import { NoAccess } from "@/modules/cms/ui";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("cms");
  return { title: t("title") };
}

export default async function WebsiteOverviewPage() {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("cms")]);
  const access = await getCmsAccess(church.slug);
  if (!access.can("cms.view") && !access.can("inquiries.view")) return <NoAccess />;

  const viewContent = access.can("cms.view");
  const [lists, inquiries] = await Promise.all([
    viewContent ? Promise.all(COLLECTION_KEYS.map((key) => access.source.list(COLLECTIONS[key].table))) : [],
    access.can("inquiries.view") ? access.source.inquiries() : [],
  ]);
  const summary: Record<string, string> = Object.fromEntries(
    COLLECTION_KEYS.map((key, index) => {
      const rows = lists[index] ?? [];
      const count = (status: string) => rows.filter((row) => row.status === status).length;
      return [
        key,
        t("overview.counts", { published: count("published"), drafts: count("draft"), review: count("in_review") }),
      ];
    }),
  );
  summary.inquiries = t("overview.newInquiries", { count: inquiries.filter((item) => item.status === "new").length });

  const areas = WEBSITE_AREAS.filter(
    (area) => area.segment !== "" && (area.key === "inquiries" ? access.can("inquiries.view") : viewContent),
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("overview.intro")}
        actions={
          church.externalSite ? (
            // Kept for a church that has both; the menu hides this page when the website is elsewhere.
            <a href={church.externalSite} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary")}>
              <Icon name="external" className="size-4" />
              {t("overview.viewSite")}
            </a>
          ) : (
            <Link href="/" className={buttonClasses("secondary")}>
              <Icon name="external" className="size-4" />
              {t("overview.viewSite")}
            </Link>
          )
        }
      />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {areas.map((area) => (
          <li key={area.key} className="grid">
            <Card className="relative flex flex-col gap-2 p-5 transition-colors hover:border-neutral-400">
              <span className="flex size-10 items-center justify-center rounded-md bg-brand-soft text-link">
                <Icon name={area.icon} />
              </span>
              <h2 className="text-h3 font-semibold">
                <Link href={websiteHref(area.segment)} className="after:absolute after:inset-0 after:rounded-lg">
                  {t(`areas.${area.key}`)}
                </Link>
              </h2>
              <p className="text-body-sm text-neutral-600">{t(`overview.about.${area.key}`)}</p>
              {summary[area.key] && (
                <p className="mt-auto pt-2 text-body-sm font-medium text-neutral-900">{summary[area.key]}</p>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
