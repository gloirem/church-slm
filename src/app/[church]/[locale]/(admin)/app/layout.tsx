import { DEMO_CHURCH_SLUG } from "@/lib/tenant/churches";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { ChurchLogo } from "@/components/layout/church-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/status-chip";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { AdminDrawer } from "@/modules/admin/drawer";
import { NavLink } from "@/modules/admin/nav-link";
import { OfflineBanner } from "@/modules/admin/offline-banner";
import {
  ADMIN_GROUPS,
  adminHref,
  getAdminSections,
  MORE_SEGMENT,
  splitForBottomNav,
} from "@/modules/admin/sections";
import { signOut } from "@/modules/auth/actions";
import { getProfile } from "@/modules/website/repository";
import { getSessionUserId } from "@/services/supabase/server";
import { isSupabaseConfigured } from "@/services/supabase/config";

export const metadata = { robots: { index: false } };

/**
 * Server-side gate. With Supabase configured, content renders only for a
 * verified session (the proxy also redirects anonymous requests). Row-level
 * security remains the real authority over data.
 */
async function SessionGate({ children }: { children: ReactNode }) {
  if (!(await getSessionUserId())) {
    redirect(localizePath(await getCurrentLocale(), "/sign-in"));
  }
  return children;
}

function ContentSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-32" />
      <Skeleton className="h-40" />
    </div>
  );
}

export default async function AdminLayout({ children }: LayoutProps<"/[church]/[locale]">) {
  const [church, locale, t, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("admin"),
    getTranslations("common"),
  ]);
  const { logo } = await getProfile(church.slug, locale);
  const connected = isSupabaseConfigured();
  const sections = getAdminSections(church);
  const bottomNav = splitForBottomNav(sections);
  const link = (section: (typeof sections)[number]) => (
    <li key={section.key}>
      <NavLink href={adminHref(section.segment)} label={t(`sections.${section.key}`)} icon={section.icon} layout="row" />
    </li>
  );

  // Rendered twice: in the desktop sidebar and in the tablet drawer.
  const sidebar = (
    <div className="rail flex min-h-full flex-col gap-5 px-3 py-4">
      <div className="flex items-center gap-3 px-2">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent font-display text-body-sm font-bold text-brand">
          EC
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-display text-body font-bold tracking-wide text-white">EYANO Church OS</span>
          <span className="truncate text-caption text-white/70">{church.name}</span>
        </span>
      </div>
      <nav aria-label={t("nav")} className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1">{sections.filter((section) => section.group === null).map(link)}</ul>
        {ADMIN_GROUPS.map((group) => {
          const items = sections.filter((section) => section.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="flex flex-col gap-1">
              <p className="eyebrow px-3 pb-1">{t(`groups.${group}`)}</p>
              <ul className="flex flex-col gap-1">{items.map(link)}</ul>
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="staff flex flex-1 bg-neutral-50">
      {/* A normal flex child, so its border and background run the full page height. */}
      <aside className="rail hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 flex h-dvh flex-col overflow-y-auto">{sidebar}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-neutral-200 bg-neutral-0 shadow-elev-1">
          <div className="flex min-h-14 items-center justify-between gap-3 px-4 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <AdminDrawer openLabel={t("openMenu")} closeLabel={t("closeMenu")}>
                {sidebar}
              </AdminDrawer>
              <span className="md:hidden">
                <ChurchLogo logo={logo} shortName={church.shortName} />
              </span>
              <p className="flex min-w-0 flex-col">
                <span className="text-caption font-medium text-neutral-600">{t("scope")}</span>
                <span className="truncate text-body-sm font-semibold">{church.name}</span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {church.slug === DEMO_CHURCH_SLUG && (
                <span className="hidden sm:block">
                  <Badge tone="info" icon="info">
                    {t("demoTitle")}
                  </Badge>
                </span>
              )}
              {!connected && (
                <span className="hidden sm:block">
                  <Badge tone="warning" icon="info">
                    {t("previewTitle")}
                  </Badge>
                </span>
              )}
              <LanguageSwitcher
                label={common("language")}
                names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
              />
              {connected && (
                <form action={signOut}>
                  <input type="hidden" name="locale" value={locale} />
                  <Button type="submit" variant="ghost" className="px-3 text-body-sm">
                    {t("signOut")}
                  </Button>
                </form>
              )}
            </div>
          </div>
          <OfflineBanner label={t("offline")} />
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-10 lg:px-8">
          {church.slug === DEMO_CHURCH_SLUG && (
            <Notice tone="info" title={t("demoTitle")}>
              {t("demoBody")}
            </Notice>
          )}
          {!connected && (
            <Notice tone="pending" title={t("previewTitle")}>
              {t("previewBody")}
            </Notice>
          )}
          <Suspense fallback={<ContentSkeleton />}>
            {connected ? <SessionGate>{children}</SessionGate> : children}
          </Suspense>
        </main>
      </div>

      <nav
        aria-label={t("nav")}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-neutral-200 bg-neutral-0 shadow-elev-1 md:hidden"
      >
        <ul className="grid auto-cols-fr grid-flow-col">
          {bottomNav.primary.map((section) => (
            <li key={section.key}>
              <NavLink
                href={adminHref(section.segment)}
                label={t(`sections.${section.key}`)}
                icon={section.icon}
                layout="tab"
              />
            </li>
          ))}
          {bottomNav.more.length > 0 && (
            <li>
              <NavLink href={adminHref(MORE_SEGMENT)} label={t("sections.more")} icon="more" layout="tab" />
            </li>
          )}
        </ul>
      </nav>
    </div>
  );
}
