import { getTranslations } from "next-intl/server";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicHeader } from "@/components/layout/public-header";
import { StickyVisit } from "@/components/layout/sticky-visit";
import { Notice } from "@/components/ui/notice";
import { getCurrentChurch } from "@/lib/tenant/current";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { getPublicTheme } from "@/modules/website/appearance";

export default async function PublicLayout({ children }: LayoutProps<"/[church]/[locale]">) {
  const [church, common, pages, nav] = await Promise.all([
    getCurrentChurch(),
    getTranslations("common"),
    getTranslations("pages.siteDisabled"),
    getTranslations("nav"),
  ]);
  const enabled = isModuleEnabled(church, "website");
  // The theme re-points the colour tokens for everything inside (globals.css).
  const theme = await getPublicTheme(church.slug);

  return (
    <div className={`theme-${theme} flex min-h-dvh flex-col bg-neutral-50`}>
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-neutral-0 focus:px-4 focus:py-3 focus:shadow-elev-2"
      >
        {common("skipToContent")}
      </a>
      <PublicHeader />
      <main id="content" className="flex-1">
        {enabled ? (
          children
        ) : (
          <div className="mx-auto max-w-xl px-4 pt-32 pb-16">
            <Notice title={pages("title")}>{pages("body")}</Notice>
          </div>
        )}
      </main>
      <PublicFooter />
      {enabled && <StickyVisit label={nav("visit")} />}
    </div>
  );
}
