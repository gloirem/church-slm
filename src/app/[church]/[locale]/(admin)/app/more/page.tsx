import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { connection } from "next/server";
import { loadMyWorkspace } from "@/modules/admin/my-workspace";
import { adminHref, getAdminSections, sectionsForUser, splitForBottomNav } from "@/modules/admin/sections";
import { isSupabaseConfigured } from "@/services/supabase/config";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.more");
  return { title: t("title") };
}

/** Modules that do not fit in the five-item mobile navigation. */
export default async function MorePage() {
  const [church, t] = await Promise.all([getCurrentChurch(), getTranslations("admin")]);
  const all = getAdminSections(church);
  let visible = all;
  if (isSupabaseConfigured()) {
    await connection();
    const me = await loadMyWorkspace(church.slug);
    visible = me ? sectionsForUser(all, me.held, me.departments.length > 0) : all.filter((section) => section.key === "dashboard");
  }
  const { more } = splitForBottomNav(visible);

  return (
    <>
      <PageHeader title={t("more.title")} description={t("more.intro")} />
      <Card>
        <ul className="flex flex-col divide-y divide-neutral-200">
          {more.map((section) => (
            <li key={section.key}>
              <Link
                href={adminHref(section.segment)}
                className="flex min-h-14 items-center gap-3 px-4 text-body font-medium hover:bg-neutral-50"
              >
                <Icon name={section.icon} className="size-5 text-neutral-600" />
                <span className="flex-1">{t(`sections.${section.key}`)}</span>
                <Icon name="chevron" className="size-4 text-neutral-500" />
              </Link>
            </li>
          ))}
          {church.externalSite && (
            <li>
              <a href={church.externalSite} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 px-4 text-body font-medium hover:bg-neutral-50">
                <Icon name="globe" className="size-5 text-neutral-600" />
                <span className="flex-1">{t("visitSite")}</span>
                <Icon name="external" className="size-4 text-neutral-500" />
              </a>
            </li>
          )}
        </ul>
      </Card>
    </>
  );
}
