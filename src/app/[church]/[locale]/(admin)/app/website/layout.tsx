import { getTranslations } from "next-intl/server";
import { NavLink } from "@/modules/admin/nav-link";
import { WEBSITE_AREAS, websiteHref } from "@/modules/cms/areas";

/** Section tabs shared by every screen of the website manager. */
export default async function WebsiteLayout({ children }: LayoutProps<"/[church]/[locale]/app/website">) {
  const t = await getTranslations("cms");

  return (
    <>
      <nav aria-label={t("nav")} className="-mx-4 overflow-x-auto px-4 lg:-mx-8 lg:px-8">
        <ul className="flex w-max gap-2 pb-1 lg:w-auto lg:flex-wrap">
          {WEBSITE_AREAS.map((area) => (
            <li key={area.key}>
              <NavLink
                href={websiteHref(area.segment)}
                label={t(`areas.${area.key}`)}
                icon={area.icon}
                layout="chip"
                exact={area.segment === ""}
              />
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </>
  );
}
