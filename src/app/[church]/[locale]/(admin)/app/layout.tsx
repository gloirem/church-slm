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
  const connected = isSupabaseConfigured();
  const sections = getAdminSections(church);
  const bottomNav = splitForBottomNav(sections);
  const dashboard = sections.filter((section) => section.group === null);

  return (
    <div className="flex flex-1 flex-col bg-neutral-50 md:pl-24 lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-24 flex-col gap-4 overflow-y-auto border-r border-neutral-200 bg-neutral-0 px-2 py-4 md:flex lg:w-64 lg:px-3">
        <div className="flex items-center justify-center gap-3 lg:justify-start lg:px-2">
          <ChurchLogo church={church} />
          <span className="hidden truncate text-body-sm font-semibold lg:block">{church.name}</span>
        </div>
        <nav aria-label={t("nav")} className="flex flex-col gap-4">
          <ul className="flex flex-col gap-1">
            {dashboard.map((section) => (
              <li key={section.key}>
                <NavLink
                  href={adminHref(section.segment)}
                  label={t(`sections.${section.key}`)}
                  icon={section.icon}
                  layout="rail"
                />
              </li>
            ))}
          </ul>
          {ADMIN_GROUPS.map((group) => {
            const items = sections.filter((section) => section.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="flex flex-col gap-1 border-t border-neutral-200 pt-3 lg:border-0 lg:pt-0">
                <p className="eyebrow hidden px-3 pb-1 text-neutral-600 lg:block">{t(`groups.${group}`)}</p>
                <ul className="flex flex-col gap-1">
                  {items.map((section) => (
                    <li key={section.key}>
                      <NavLink
                        href={adminHref(section.segment)}
                        label={t(`sections.${section.key}`)}
                        icon={section.icon}
                        layout="rail"
                      />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
      </aside>

      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-neutral-0 shadow-elev-1">
        <div className="flex min-h-14 items-center justify-between gap-3 px-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span className="md:hidden">
              <ChurchLogo church={church} />
            </span>
            <p className="flex min-w-0 flex-col">
              <span className="text-caption font-medium text-neutral-600">{t("scope")}</span>
              <span className="truncate text-body-sm font-semibold">{church.name}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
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

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-10 lg:px-8">
        {connected ? (
          <Suspense fallback={<ContentSkeleton />}>
            <SessionGate>{children}</SessionGate>
          </Suspense>
        ) : (
          <>
            <Notice tone="pending" title={t("previewTitle")}>
              {t("previewBody")}
            </Notice>
            {children}
          </>
        )}
      </main>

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
