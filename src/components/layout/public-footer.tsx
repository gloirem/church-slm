import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PLATFORM_NAME } from "@/config/platform";
import { Link } from "@/i18n/navigation";
import { localize } from "@/lib/i18n-text";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { DEFAULT_FOOTER_NAV, isExternalHref, LEGAL_NAV, navPath } from "@/modules/website/navigation";
import { getNavigation, getProfile, getSections } from "@/modules/website/repository";
import { ChurchLogo } from "./church-logo";

const LINK = "flex min-h-11 items-center rounded-md text-body-sm text-white/80 underline-offset-4 hover:text-white hover:underline";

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
  const [profile, navigation, { footer }] = await Promise.all([
    getProfile(church.slug, locale),
    getNavigation(church.slug, locale),
    getSections(church.slug),
  ]);
  const tagline = localize(footer?.tagline, locale)?.text;
  const verse = localize(footer?.verse, locale)?.text;
  const city = localize(footer?.city, locale)?.text ?? church.location?.[locale];
  const { address } = profile;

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
    <footer className="on-photo border-t border-white/10 bg-ink pb-20 text-white/80 lg:pb-0">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-2 md:py-20 lg:grid-cols-[1.4fr_1fr_1.2fr] lg:gap-16">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-4">
            <ChurchLogo logo={profile.logo} shortName={church.shortName} className="size-16" />
            <p className="font-poster max-w-48 text-h1 leading-none text-white">{church.name}</p>
          </div>
          {(tagline ?? city) && <p className="text-body-sm text-white/80">{tagline ?? city}</p>}
          {verse && (
            <p className="font-poster mt-3 max-w-sm border-l-2 border-accent pl-4 text-h2 text-white">
              {verse}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <h2 className="eyebrow text-accent">{t("contactTitle")}</h2>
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
            <ul className="flex flex-wrap gap-x-5 border-t border-white/15 pt-2">
              {social.map((item) => (
                <li key={item.href}>
                  <FooterLink href={item.href}>{item.label}</FooterLink>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label={t("linksTitle")} className="flex flex-col gap-3 md:col-span-2 lg:col-span-1">
          <h2 className="eyebrow text-accent">{t("linksTitle")}</h2>
          <ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-3 lg:grid-cols-2">
            {links.map((link) => (
              <li key={`${link.href}-${link.label}`}>
                <FooterLink href={link.href}>{link.label}</FooterLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col gap-x-6 gap-y-1 px-5 py-4 text-caption font-medium text-white/75 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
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
