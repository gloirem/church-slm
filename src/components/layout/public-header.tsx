import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { DEFAULT_HEADER_NAV, isExternalHref, navPath } from "@/modules/website/navigation";
import { getNavigation, getProfile } from "@/modules/website/repository";
import { ChurchLogo } from "./church-logo";
import { LanguageSwitcher } from "./language-switcher";
import { MobileMenu } from "./mobile-menu";

const NAV_LINK =
  "flex min-h-11 items-center rounded-md px-2.5 text-body-sm font-medium whitespace-nowrap text-white/90 underline-offset-8 hover:text-white hover:underline xl:px-3.5";

/**
 * Header of the public site. It lies over the photograph that opens every
 * page: transparent at the top, solid once the page scrolls (CSS only, see
 * `.site-header` in globals.css). Always dark, whatever the theme.
 */
export async function PublicHeader() {
  const [church, locale, nav, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("nav"),
    getTranslations("common"),
  ]);
  const [profile, navigation] = await Promise.all([
    getProfile(church.slug, locale),
    getNavigation(church.slug, locale),
  ]);

  const pages =
    navigation.header.length > 0
      ? navigation.header.map((item) => ({ href: item.href, label: item.label }))
      : DEFAULT_HEADER_NAV.map((key) => ({ href: navPath(key), label: nav(key) }));

  return (
    <header className="site-header on-photo fixed inset-x-0 top-0 z-30">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-3 px-4 md:h-20 md:px-6">
        <Link href="/" className="flex min-h-11 min-w-0 items-center gap-3 rounded-md">
          <ChurchLogo logo={profile.logo} shortName={church.shortName} className="size-12 md:size-14" />
          <span className="font-poster line-clamp-2 max-w-40 text-body leading-[1.05] sm:max-w-none sm:text-h3 lg:max-w-36 xl:max-w-none">
            {church.name}
          </span>
        </Link>

        <nav aria-label={nav("main")} className="hidden lg:block">
          <ul className="flex items-center">
            {pages.map((page) => (
              <li key={page.href}>
                {isExternalHref(page.href) ? (
                  <a href={page.href} className={NAV_LINK} rel="noopener noreferrer">
                    {page.label}
                  </a>
                ) : (
                  <Link href={page.href} className={NAV_LINK}>
                    {page.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <LanguageSwitcher
            label={common("language")}
            names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
          />
          <span className="ml-2 hidden lg:block">
            <Link href="/visit" className={buttonClasses("primary", "px-4 text-body-sm whitespace-nowrap")}>
              {nav("visit")}
            </Link>
          </span>
          <MobileMenu
            items={[
              { href: "/", label: nav("home") },
              ...pages,
              { href: "/visit", label: nav("visit") },
              { href: "/sign-in", label: nav("signIn") },
            ]}
            openLabel={nav("openMenu")}
            closeLabel={nav("closeMenu")}
            navLabel={nav("main")}
          />
        </div>
      </div>
    </header>
  );
}
