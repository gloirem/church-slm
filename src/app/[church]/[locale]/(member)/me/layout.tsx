import { DEMO_CHURCH_SLUG } from "@/lib/tenant/churches";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { ChurchLogo } from "@/components/layout/church-logo";
import { HelpPanel, type HelpLabels, type PageHelp } from "@/modules/help/help-panel";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { appearanceStyle, fullLook } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { MemberTabs, MemberTopStart } from "@/modules/portal/member-nav";
import { getTabLabels, MemberTabBar } from "@/modules/portal/member-tab-bar";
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

/** The member app: a light app of its own, with its tab bar; the workspace keeps its side menu and its dark look. */
export default async function MemberLayout({ children }: { children: ReactNode }) {
  const [church, locale, t, admin, help, labels] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("portal"),
    getTranslations("admin"),
    getTranslations("help"),
    getTabLabels(),
  ]);
  const [{ logo }, look] = await Promise.all([getProfile(church.slug, locale), getAppearance(church.slug)]);
  const settings = fullLook(look.settings, church.staff?.theme);
  const connected = isSupabaseConfigured();

  return (
    // The church's colours from Administration → Apparence, always on light pages.
    <div className="member-space member-app flex flex-1 flex-col text-neutral-900" style={appearanceStyle({ ...settings, look: "classic" }) as CSSProperties}>
      <header className="member-top print:hidden">
        <MemberTopStart labels={labels} backLabel={t("app.back")}>
          {look.logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- the church's saved logo (data URL)
            <img src={look.logo} alt="" width={36} height={36} className="size-9 shrink-0 rounded-full bg-white object-contain" />
          ) : (
            <ChurchLogo logo={logo} shortName={church.shortName} />
          )}
          <span className="truncate text-body font-bold tracking-tight text-white">{church.name}</span>
        </MemberTopStart>
        <HelpPanel pages={help.raw("pages") as Record<string, PageHelp>} labels={help.raw("ui") as HelpLabels} supportEmail={church.supportEmail} />
      </header>
      <main className="member-main">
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
      <Suspense fallback={<MemberTabs labels={labels} title={t("app.menu")} hidden={isModuleEnabled(church, "events") ? [] : ["events"]} />}>
        <MemberTabBar />
      </Suspense>
    </div>
  );
}
