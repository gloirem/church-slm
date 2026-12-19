import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { buttonClasses } from "@/components/ui/button";
import { getCurrentChurch } from "@/lib/tenant/current";
import { ChurchLogo } from "./church-logo";
import { LanguageSwitcher } from "./language-switcher";
import { MobileMenu } from "./mobile-menu";

export async function PublicHeader() {
  const [church, nav, common] = await Promise.all([
    getCurrentChurch(),
    getTranslations("nav"),
    getTranslations("common"),
  ]);

  const pages = [
    { href: "/about", label: nav("about") },
    { href: "/sermons", label: nav("sermons") },
    { href: "/events", label: nav("events") },
    { href: "/visit", label: nav("visit") },
    { href: "/contact", label: nav("contact") },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-neutral-50 shadow-elev-1">
      <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href="/" className="flex min-h-11 min-w-0 items-center gap-3 rounded-md">
          <ChurchLogo church={church} />
          <span className="line-clamp-2 font-serif text-body leading-5 font-semibold text-neutral-900 sm:text-h3">
            {church.name}
          </span>
        </Link>

        <nav aria-label={nav("main")} className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {pages.map((page) => (
              <li key={page.href}>
                <Link
                  href={page.href}
                  className="flex min-h-11 items-center rounded-md px-3 text-body-sm font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900"
                >
                  {page.label}
                </Link>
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
            <Link href="/sign-in" className={buttonClasses("secondary", "px-4 text-body-sm")}>
              {nav("signIn")}
            </Link>
          </span>
          <MobileMenu
            items={[{ href: "/", label: nav("home") }, ...pages, { href: "/sign-in", label: nav("signIn") }]}
            openLabel={nav("openMenu")}
            closeLabel={nav("closeMenu")}
            navLabel={nav("main")}
          />
        </div>
      </div>
    </header>
  );
}
