import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ADMIN_SEGMENTS, getAdminSections } from "@/modules/admin/sections";

type Props = PageProps<"/[church]/[locale]/app/[section]">;

export function generateStaticParams() {
  return ADMIN_SEGMENTS.map((section) => ({ section }));
}

async function findSection(params: Props["params"]) {
  const [{ section: segment }, church] = await Promise.all([params, getCurrentChurch()]);
  // A module outside the church's package does not exist for that church.
  return getAdminSections(church).find((section) => section.segment === segment);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [section, t] = await Promise.all([findSection(params), getTranslations("admin.sections")]);
  return section ? { title: t(section.key) } : {};
}

/** Placeholder for workspace modules that later phases will deliver. */
export default async function SectionPage({ params }: Props) {
  const [section, t] = await Promise.all([findSection(params), getTranslations("admin")]);
  if (!section) notFound();
  const name = t(`sections.${section.key}`);

  return (
    <>
      <PageHeader title={name} />
      <EmptyState
        title={t("sectionPending.title")}
        description={t("sectionPending.body", { section: name })}
        action={
          <Link href="/app" className={buttonClasses("secondary")}>
            {t("sectionPending.back")}
          </Link>
        }
      />
    </>
  );
}
