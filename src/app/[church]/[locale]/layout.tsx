import type { Metadata, Viewport } from "next";
import { Geist, Manrope, Outfit, Bricolage_Grotesque, Inter, Josefin_Sans, Newsreader, Plus_Jakarta_Sans, Source_Sans_3, Source_Serif_4 } from "next/font/google";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";
import { ServiceWorker } from "@/components/pwa/install-app";
import { isLocale, LOCALES } from "@/i18n/config";
import { siteOrigin } from "@/lib/seo";
import { getChurch, getChurches } from "@/lib/tenant/churches";
import { brandCssVars } from "@/lib/tenant/theme";
import { getProfile } from "@/modules/website/repository";
import "../../globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
// Headings of the staff area only: not preloaded, so public pages never download it.
const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-source-serif",
  weight: "variable",
  preload: false,
});
// Headline face of the public site (docs/public-site-design.md). Variable: weight, width and optical size.
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-bricolage",
  axes: ["opsz", "wdth"],
});

// Faces of a church's own staff look (Church.staff). Not preloaded: only signed-in screens use them.
const josefin = Josefin_Sans({ subsets: ["latin"], display: "swap", variable: "--font-josefin", weight: ["600", "700"], preload: false });
// The management area and sign-in pages (premium look, 21 Dec 2026).
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], display: "swap", variable: "--font-jakarta", weight: ["400", "500", "600", "700", "800"], preload: false });
// Typefaces of the ready-made looks (Apparence): only the chosen one is downloaded.
const geist = Geist({ subsets: ["latin"], display: "swap", variable: "--font-geist", preload: false });
const manrope = Manrope({ subsets: ["latin"], display: "swap", variable: "--font-manrope", preload: false });
// Scripture and spoken words in the student space.
const newsreader = Newsreader({ subsets: ["latin"], display: "swap", variable: "--font-newsreader", style: "italic", axes: ["opsz"], preload: false });
const outfit = Outfit({ subsets: ["latin"], display: "swap", variable: "--font-outfit", preload: false });
const sourceSans = Source_Sans_3({ subsets: ["latin"], display: "swap", variable: "--font-source-sans", weight: ["400", "600", "700"], preload: false });

export function generateStaticParams() {
  return getChurches().flatMap((church) => LOCALES.map((locale) => ({ church: church.slug, locale })));
}

export const viewport: Viewport = { themeColor: "#FAF8F5" };

export async function generateMetadata({ params }: LayoutProps<"/[church]/[locale]">): Promise<Metadata> {
  const { church: slug, locale } = await params;
  const church = getChurch(slug);
  if (!church || !isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "meta" });

  return {
    metadataBase: new URL(siteOrigin(church)),
    title: { default: church.name, template: `%s · ${church.name}` },
    description: t("description", { church: church.name }),
    openGraph: { siteName: church.name, type: "website" },
    // Installable on phones (see /manifest.webmanifest and public/sw.js).
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: church.shortName, statusBarStyle: "default" },
    ...(church.app ? { icons: { icon: `${church.app.icons}/icon-192.png`, apple: `${church.app.icons}/apple-touch-icon.png` } } : {}),
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[church]/[locale]">) {
  const { church: slug, locale } = await params;
  const church = getChurch(slug);
  if (!church || !isLocale(locale)) notFound();
  // Colours published in the church's profile replace the tenant defaults.
  const { brand } = await getProfile(church.slug, locale);

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${sourceSerif.variable} ${bricolage.variable} ${josefin.variable} ${sourceSans.variable} ${jakarta.variable} ${geist.variable} ${manrope.variable} ${outfit.variable} ${newsreader.variable} antialiased`}
      style={brandCssVars({ ...church.brand, ...brand }) as CSSProperties}
    >
      <body className="flex min-h-dvh flex-col">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
