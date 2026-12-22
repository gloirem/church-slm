import { DEMO_CHURCH_SLUG } from "@/lib/tenant/churches";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { ChurchLogo } from "@/components/layout/church-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { HelpPanel, type HelpLabels, type PageHelp } from "@/modules/help/help-panel";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { signOut } from "@/modules/auth/actions";
import { appearanceStyle, fullLook } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import { getProfile } from "@/modules/website/repository";
import { isSupabaseConfigured } from "@/services/supabase/config";
import { getSessionUserId } from "@/services/supabase/server";

export const metadata = { robots: { index: false } };

/**
 * Server-side gate, as in the staff area: content renders only for a verified
 * session (the proxy also redirects anonymous requests). Row-level security
 * remains the real authority over data.
 */
async function SessionGate({ children }: { children: ReactNode }) {
  if (!(await getSessionUserId())) {
    redirect(localizePath(await getCurrentLocale(), "/sign-in"));
  }
  return children;
}

/** The member's own space: one column, readable on a phone. */
export default async function MemberLayout({ children }: { children: ReactNode }) {
  const [church, locale, t, admin, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("portal"),
    getTranslations("admin"),
    getTranslations("common"),
  ]);
  const help = await getTranslations("help");
  const [{ logo }, look] = await Promise.all([getProfile(church.slug, locale), getAppearance(church.slug)]);
  const settings = fullLook(look.settings, church.staff?.theme);
  const connected = isSupabaseConfigured();

  return (
    // The church's colours from Administration → Apparence (buttons, links).
    <div className="member-space flex flex-1 flex-col bg-neutral-50 text-neutral-900" style={appearanceStyle(settings) as CSSProperties} data-look={settings.look}>
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-neutral-0 shadow-elev-1 print:hidden">
        <div className="mx-auto flex min-h-14 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-3">
            {look.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the church's saved logo (data URL)
              <img src={look.logo} alt="" width={36} height={36} className="size-9 rounded-full bg-white object-contain" />
            ) : (
              <ChurchLogo logo={logo} shortName={church.shortName} />
            )}
            <p className="hidden min-w-0 flex-col sm:flex">
              <span className="text-caption font-medium text-neutral-600">{t("space")}</span>
              <span className="truncate text-body-sm font-semibold">{church.name}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <HelpPanel pages={help.raw("pages") as Record<string, PageHelp>} labels={help.raw("ui") as HelpLabels} />
            <LanguageSwitcher
              label={common("language")}
              names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
            />
            {connected && (
              <form action={signOut}>
                <input type="hidden" name="locale" value={locale} />
                <Button type="submit" variant="ghost" className="px-3 text-body-sm">
                  {admin("signOut")}
                </Button>
              </form>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-6 pb-10">
        {church.slug === DEMO_CHURCH_SLUG && (
          <Notice tone="info" title={admin("demoTitle")}>
            {admin("demoBody")}
          </Notice>
        )}
        {!connected && (
          <Notice tone="pending" title={admin("previewTitle")}>
            {t("preview")}
          </Notice>
        )}
        <Suspense
          fallback={
            <div className="flex flex-col gap-4">
              <Skeleton className="h-9 w-56" />
              <Skeleton className="h-40" />
              <Skeleton className="h-32" />
            </div>
          }
        >
          {connected ? <SessionGate>{children}</SessionGate> : children}
        </Suspense>
      </main>
    </div>
  );
}
