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
import { Link } from "@/i18n/navigation";
import { signOut } from "@/modules/auth/actions";
import { appearanceStyle, fullLook } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import { STUDENT_HOME } from "@/modules/portal/model";
import { MemberTabBar } from "@/modules/portal/member-tab-bar";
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

/** The student space: a dark bar in the church's colour, then full-width pages to read on white. */
export default async function StudentLayout({ children }: { children: ReactNode }) {
  const [church, locale, t, admin, common, portal, help] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("academy.me"),
    getTranslations("admin"),
    getTranslations("common"),
    getTranslations("portal"),
    getTranslations("help"),
  ]);
  const [{ logo }, look] = await Promise.all([getProfile(church.slug, locale), getAppearance(church.slug)]);
  const settings = fullLook(look.settings, church.staff?.theme);
  const connected = isSupabaseConfigured();

  return (
    // The church's colours on light pages, whatever the look chosen for the workspace; the bar wears the dark look.
    <div className="member-space student-space flex flex-1 flex-col text-neutral-900" style={appearanceStyle({ ...settings, look: "classic" }) as CSSProperties}>
      <header className="member-space student-bar print:hidden" style={appearanceStyle({ ...settings, look: "minuit" }) as CSSProperties} data-look="minuit">
        <div className="student-wide flex min-h-[4.25rem] items-center justify-between gap-3">
          <Link href={STUDENT_HOME} className="flex min-w-0 items-center gap-3 text-white">
            {look.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- the church's saved logo (data URL)
              <img src={look.logo} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full bg-white object-contain" />
            ) : (
              <ChurchLogo logo={logo} shortName={church.shortName} />
            )}
            <span className="hidden truncate text-body font-extrabold tracking-tight sm:block">{t("title")}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <HelpPanel pages={help.raw("pages") as Record<string, PageHelp>} labels={help.raw("ui") as HelpLabels} supportEmail={church.supportEmail} />
            <LanguageSwitcher label={common("language")} names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }} />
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
      <main className="flex flex-1 flex-col">
        {(church.slug === DEMO_CHURCH_SLUG || !connected) && (
          <div className="student-column pb-6 print:hidden">
            {church.slug === DEMO_CHURCH_SLUG && <Notice tone="info" title={admin("demoTitle")}>{admin("demoBody")}</Notice>}
            {!connected && <Notice tone="pending" title={admin("previewTitle")}>{portal("preview")}</Notice>}
          </div>
        )}
        <Suspense fallback={<div className="student-column flex flex-col gap-4"><Skeleton className="h-56" /><Skeleton className="h-40" /></div>}>
          {connected ? <SessionGate>{children}</SessionGate> : children}
        </Suspense>
      </main>
      {connected && (
        <Suspense fallback={null}>
          <MemberTabBar membersOnly />
        </Suspense>
      )}
    </div>
  );
}
