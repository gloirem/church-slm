import { getTranslations } from "next-intl/server";
import { PublicFooter } from "@/components/layout/public-footer";
import { PublicHeader } from "@/components/layout/public-header";
import { Notice } from "@/components/ui/notice";
import { getCurrentChurch } from "@/lib/tenant/current";
import { isModuleEnabled } from "@/lib/tenant/modules";

export default async function PublicLayout({ children }: LayoutProps<"/[church]/[locale]">) {
  const [church, common, pages] = await Promise.all([
    getCurrentChurch(),
    getTranslations("common"),
    getTranslations("pages.siteDisabled"),
  ]);

  return (
    <>
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-neutral-0 focus:px-4 focus:py-3 focus:shadow-elev-2"
      >
        {common("skipToContent")}
      </a>
      <PublicHeader />
      <main id="content" className="flex-1">
        {isModuleEnabled(church, "website") ? (
          children
        ) : (
          <div className="mx-auto max-w-xl px-4 py-16">
            <Notice title={pages("title")}>{pages("body")}</Notice>
          </div>
        )}
      </main>
      <PublicFooter />
    </>
  );
}
