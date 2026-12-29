import { DEMO_CHURCH_SLUG } from "@/lib/tenant/churches";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { ChurchLogo } from "@/components/layout/church-logo";
import { EyanoTechIcon, PoweredBy } from "@/components/layout/eyano-tech-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/status-chip";
import { localizePath } from "@/lib/routing";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { CommandPalette, type PaletteItem } from "@/modules/admin/command-palette";
import { AdminDrawer } from "@/modules/admin/drawer";
import { NavLink } from "@/modules/admin/nav-link";
import { SheetPageMode } from "@/modules/interviews/followup-client";
import { OfflineBanner } from "@/modules/admin/offline-banner";
import {
  ADMIN_GROUPS,
  adminHref,
  getAdminSections,
  MORE_SEGMENT,
  sectionsForUser,
  splitForBottomNav,
  type AdminSection,
} from "@/modules/admin/sections";
import { loadMyWorkspace } from "@/modules/admin/my-workspace";
import { GuidedTour, type TourLabels, type TourStep } from "@/modules/help/guided-tour";
import { HelpPanel, type HelpLabels, type PageHelp } from "@/modules/help/help-panel";
import { signOut } from "@/modules/auth/actions";
import { appearanceData, appearanceStyle, fullLook } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import { getProfile } from "@/modules/website/repository";
import { createSupabaseServerClient, getSessionUserId } from "@/services/supabase/server";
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

/** Who is signed in: their initials on a disc (a photo will take its place once profiles hold one) and their name. */
async function SignedIn() {
  const userId = await getSessionUserId();
  if (!userId) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = supabase ? await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle() : { data: null };
  const name = (data?.display_name ?? "").trim();
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full text-caption font-bold text-white shadow-[0_6px_14px_-6px_rgb(16_24_40/0.45)] ring-2 ring-white" style={{ background: "var(--button-fill)" }}>
        {initials || "•"}
      </span>
      {name && <span className="hidden max-w-40 truncate text-body-sm font-semibold text-neutral-900 sm:block">{name}</span>}
    </span>
  );
}

/** Renders the menus with only the entries this person's roles open (all of them without a database). */
async function ForPerson({ churchSlug, sections, connected, children }: { churchSlug: string; sections: AdminSection[]; connected: boolean; children: (visible: AdminSection[]) => ReactNode }) {
  if (!connected) return children(sections);
  const me = await loadMyWorkspace(churchSlug);
  if (!me) return children(sections.filter((section) => section.key === "dashboard"));
  return children(sectionsForUser(sections, me.held, me.departments.length > 0));
}

function NavSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-2">
      {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="h-9" />)}
    </div>
  );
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
  const [{ logo }, look] = await Promise.all([getProfile(church.slug, locale), getAppearance(church.slug)]);
  const settings = fullLook(look.settings, church.staff?.theme);
  // The church's own logo from Administration → Apparence, else the one in its tenant record.
  const staffLogo = look.logo ?? church.staff?.logo ?? null;
  const connected = isSupabaseConfigured();
  const help = await getTranslations("help");
  const sections = getAdminSections(church);
  const bottomNav = (visible: AdminSection[]) => splitForBottomNav(visible);
  const paletteFor = (visible: AdminSection[]): PaletteItem[] => [
    ...(
      [
        ["addMember", "/app/members/new", "plus", "members"],
        ["recordAttendance", "/app/attendance", "check", "attendance"],
        ["recordIncome", "/app/finance/income", "wallet", "finance"],
        ["paymentRequest", "/app/finance/requests", "file", "finance"],
        ["newMessage", "/app/communications", "megaphone", "communications"],
        ["newEvent", "/app/events", "calendar", "events"],
        ["analytics", "/app/reports?tab=analytics", "chart", "reports"],
        ["myProfile", "/me", "users", null],
      ] as const
    )
      .filter(([, , , key]) => key === null || visible.some((section) => section.key === key))
      .map(([key, href, icon]) => ({ label: t(`palette.${key}`), href, icon, kind: "action" as const })),
    ...visible.map((section) => ({ label: t(`sections.${section.key}`), href: adminHref(section.segment), icon: section.icon, kind: "page" as const })),
  ];
  const link = (section: (typeof sections)[number]) => (
    <li key={section.key}>
      <NavLink
        href={adminHref(section.segment)}
        label={t(`sections.${section.key}`)}
        icon={section.icon}
        layout="row"
        exclude={sections.filter((other) => other.segment.startsWith(`${section.segment}/`) && section.segment !== "").map((other) => adminHref(other.segment))}
      />
    </li>
  );

  // Rendered twice: in the desktop sidebar and in the tablet drawer.
  const sidebar = (
    <div className="rail flex min-h-full shrink-0 flex-col gap-5 rounded-[26px] px-3 py-5">
      <div className="flex items-center gap-3 px-2">
        {staffLogo ? (
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-[0_6px_16px_-8px_rgb(16_24_40/0.35)] ring-1 ring-neutral-100">
            {/* eslint-disable-next-line @next/next/no-img-element -- a saved data URL or a file of the site */}
            <img src={staffLogo} alt="" width={40} height={40} className="size-10 object-contain" />
          </span>
        ) : (
          <ChurchLogo logo={logo} shortName={church.shortName} className="size-11" />
        )}
        <span className="font-display text-body leading-tight font-bold text-neutral-900">{church.name}</span>
      </div>
      <Suspense fallback={<NavSkeleton />}>
        <ForPerson churchSlug={church.slug} sections={sections} connected={connected}>
          {(visible) => (
      <nav aria-label={t("nav")} data-tour="menu" className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1">{visible.filter((section) => section.group === null).map(link)}</ul>
        {ADMIN_GROUPS.map((group) => {
          const items = visible.filter((section) => section.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="flex flex-col gap-1">
              <p className="eyebrow px-3 pb-1">{t(`groups.${group}`)}</p>
              <ul className="flex flex-col gap-1">{items.map(link)}</ul>
            </div>
          );
        })}
      </nav>
          )}
        </ForPerson>
      </Suspense>
      {church.externalSite && (
        <a href={church.externalSite} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-body-sm font-medium text-neutral-700 hover:bg-neutral-100">
          <Icon name="globe" className="size-5" />
          <span className="flex-1">{t("visitSite")}</span>
          <Icon name="external" className="size-4 text-neutral-500" />
        </a>
      )}
      <div className="rail-footer mt-auto flex items-center gap-3 rounded-[18px] p-3">
        <EyanoTechIcon className="size-9 shrink-0" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-body-sm font-bold text-neutral-900">EYANO Church OS</span>
          <span className="truncate text-caption text-neutral-500">Powered by Eyano Tech</span>
        </span>
      </div>
    </div>
  );

  return (
    <div
      className={`staff flex flex-1 bg-neutral-50 ${church.staff ? `theme-${church.staff.theme}` : ""}`}
      style={appearanceStyle(settings) as CSSProperties}
      {...appearanceData(settings)}
    >
      <Suspense fallback={null}><SheetPageMode /></Suspense>
      {/* A normal flex child, so its border and background run the full page height. */}
      <aside className="staff-aside hidden w-[17.5rem] shrink-0 py-3 pl-3 lg:block print:hidden">
        <div className="floating sticky top-3 flex h-[calc(100dvh-1.5rem)] flex-col overflow-y-auto rounded-[26px]">{sidebar}</div>
      </aside>

      <div className="staff-column flex min-w-0 flex-1 flex-col">
        {/* staff-topbar: the strip around the bar wears the page background, so nothing scrolls into view behind it. */}
        <header className="staff-topbar sticky top-0 z-20 px-3 pt-3 pb-2 lg:px-6 print:hidden">
          <div className="floating flex min-h-16 items-center justify-between gap-3 rounded-[20px] px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <AdminDrawer openLabel={t("openMenu")} closeLabel={t("closeMenu")}>
                {sidebar}
              </AdminDrawer>
              <span className="lg:hidden">
                {staffLogo ? (
                  <span className="flex size-10 items-center justify-center overflow-hidden rounded-full bg-white shadow-elev-1">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a saved data URL or a file of the site */}
                    <img src={staffLogo} alt="" width={36} height={36} className="size-9 object-contain" />
                  </span>
                ) : (
                  <ChurchLogo logo={logo} shortName={church.shortName} className="size-10" />
                )}
              </span>
              <p className="hidden truncate font-display text-body font-bold text-neutral-900 sm:block">{church.name}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Suspense fallback={null}>
                <ForPerson churchSlug={church.slug} sections={sections} connected={connected}>
                  {(visible) => (
              <CommandPalette
                items={paletteFor(visible)}
                labels={{
                  button: t("palette.button"),
                  placeholder: t("palette.placeholder"),
                  pages: t("palette.pages"),
                  actions: t("palette.actions"),
                  empty: t("palette.empty"),
                  hint: t("palette.hint"),
                  close: t("palette.close"),
                }}
              />
                  )}
                </ForPerson>
              </Suspense>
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
              <HelpPanel pages={help.raw("pages") as Record<string, PageHelp>} labels={help.raw("ui") as HelpLabels} supportEmail={church.supportEmail} />
              <LanguageSwitcher
                label={common("language")}
                names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
              />
              {connected && (
                <Suspense fallback={null}>
                  <SignedIn />
                </Suspense>
              )}
              {connected && (
                <form action={signOut}>
                  <input type="hidden" name="locale" value={locale} />
                  <Button type="submit" variant="ghost" className="px-3 text-body-sm" aria-label={t("signOut")}>
                    <Icon name="external" className="size-5 sm:hidden" />
                    <span className="hidden sm:inline">{t("signOut")}</span>
                  </Button>
                </form>
              )}
            </div>
          </div>
          <OfflineBanner label={t("offline")} />
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-10 lg:px-8">
          {church.slug === DEMO_CHURCH_SLUG && (
            <Notice tone="info" title={t("demoTitle")} className="print:hidden">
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
          <footer className="mt-auto border-t border-neutral-200 pt-4 text-neutral-600 print:hidden">
            <PoweredBy />
          </footer>
        </main>
      </div>
      <GuidedTour steps={help.raw("tour.steps") as TourStep[]} labels={help.raw("tour.labels") as TourLabels} />

      <Suspense fallback={null}>
        <ForPerson churchSlug={church.slug} sections={sections} connected={connected}>
          {(visible) => (
      <nav
        aria-label={t("nav")}
        data-tour="menu"
        className="floating fixed inset-x-3 bottom-3 z-20 rounded-[22px] md:hidden print:hidden"
      >
        <ul className="grid auto-cols-fr grid-flow-col">
          {bottomNav(visible).primary.map((section) => (
            <li key={section.key}>
              <NavLink
                href={adminHref(section.segment)}
                label={t(`sections.${section.key}`)}
                icon={section.icon}
                layout="tab"
                exclude={sections.filter((other) => other.segment.startsWith(`${section.segment}/`) && section.segment !== "").map((other) => adminHref(other.segment))}
              />
            </li>
          ))}
          {bottomNav(visible).more.length > 0 && (
            <li>
              <NavLink href={adminHref(MORE_SEGMENT)} label={t("sections.more")} icon="more" layout="tab" />
            </li>
          )}
        </ul>
      </nav>
          )}
        </ForPerson>
      </Suspense>
    </div>
  );
}
