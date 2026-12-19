import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PLATFORM_NAME } from "@/config/platform";
import { Link } from "@/i18n/navigation";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { DEFAULT_FOOTER_NAV, isExternalHref, LEGAL_NAV, navPath } from "@/modules/website/navigation";
import { getEditorial, getNavigation, getProfile } from "@/modules/website/repository";

const LINK = "flex min-h-11 items-center rounded-md text-body-sm text-neutral-200 hover:text-white hover:underline";

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return isExternalHref(href) ? (
    <a href={href} className={LINK} rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    <Link href={href} className={LINK}>
      {children}
    </Link>
  );
}

export async function PublicFooter() {
  const [church, locale, t, nav, meta] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("footer"),
    getTranslations("nav"),
    getTranslations("meta"),
  ]);
  const [profile, navigation] = await Promise.all([
    getProfile(church.slug, locale),
    getNavigation(church.slug, locale),
  ]);
  const editorial = getEditorial(church.slug);
  const tagline = localize(editorial?.organization.tagline, locale)?.text;
  const verse = localize(editorial?.organization.footer_verse, locale)?.text;
  const address = localize(editorial?.location.address, locale)?.text ?? profile.address;

  const links =
    navigation.footer.length > 0
      ? navigation.footer.map((item) => ({ href: item.href, label: item.label }))
      : DEFAULT_FOOTER_NAV.map((key) => ({ href: navPath(key), label: nav(key) }));
  const social = [
    profile.social.facebook && { href: profile.social.facebook, label: "Facebook" },
    profile.social.youtube && { href: profile.social.youtube, label: "YouTube" },
    profile.social.instagram && { href: profile.social.instagram, label: "Instagram" },
    profile.social.whatsappChannel && { href: profile.social.whatsappChannel, label: t("whatsappChannel") },
  ].filter((item) => !!item);
  const hasContact = address || profile.phone || profile.whatsappUrl || profile.email;

  return (
    <footer className="on-dark bg-neutral-900 pb-16 text-neutral-200 lg:pb-0">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 md:grid-cols-2 md:py-16 lg:grid-cols-[1.4fr_1fr_1.2fr] lg:gap-16">
        <div className="flex flex-col gap-3">
          <p className="font-serif text-h2 font-semibold text-white">{church.name}</p>
          {(tagline ?? church.location?.[locale]) && (
            <p className="text-body-sm text-neutral-200">{tagline ?? church.location?.[locale]}</p>
          )}
          {verse && (
            <p className="mt-2 max-w-sm border-l-2 border-white/30 pl-4 font-serif text-body-lg text-white italic">
              {verse}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="eyebrow text-white">{t("contactTitle")}</h2>
          {hasContact ? (
            <ul className="flex flex-col text-body-sm">
              {address && <li className="max-w-xs py-1.5">{address}</li>}
              {profile.phone && (
                <li>
                  <a href={`tel:${profile.phone.replace(/[^+\d]/g, "")}`} className={LINK}>
                    {profile.phone}
                  </a>
                </li>
              )}
              {profile.whatsappUrl && <li><FooterLink href={profile.whatsappUrl}>WhatsApp</FooterLink></li>}
              {profile.email && (
                <li>
                  <a href={`mailto:${profile.email}`} className={`${LINK} break-all`}>
                    {profile.email}
                  </a>
                </li>
              )}
            </ul>
          ) : (
            <p className="text-body-sm">{t("contactEmpty")}</p>
          )}
          {social.length > 0 && (
            <ul className="flex flex-wrap gap-x-5 border-t border-neutral-700 pt-2">
              {social.map((item) => (
                <li key={item.href}>
                  <FooterLink href={item.href}>{item.label}</FooterLink>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label={t("linksTitle")} className="flex flex-col gap-3 md:col-span-2 lg:col-span-1">
          <h2 className="eyebrow text-white">{t("linksTitle")}</h2>
          <ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-2">
            {links.map((link) => (
              <li key={`${link.href}-${link.label}`}>
                <FooterLink href={link.href}>{link.label}</FooterLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-neutral-700">
        <div className="mx-auto flex max-w-6xl flex-col gap-x-6 gap-y-1 px-4 py-4 text-caption font-medium text-neutral-200 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <p>{t("rights", { church: church.name })}</p>
          <ul className="flex flex-wrap gap-x-5">
            {LEGAL_NAV.map((key) => (
              <li key={key}>
                <Link href={navPath(key)} className="flex min-h-11 items-center rounded-md hover:text-white hover:underline">
                  {nav(key)}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/sign-in" className="flex min-h-11 items-center rounded-md hover:text-white hover:underline">
                {nav("signIn")}
              </Link>
            </li>
          </ul>
          <p>{meta("poweredBy", { platform: PLATFORM_NAME })}</p>
        </div>
      </div>
    </footer>
  );
}
