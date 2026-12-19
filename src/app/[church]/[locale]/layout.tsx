import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { CSSProperties } from "react";
import { isLocale, LOCALES } from "@/i18n/config";
import { getChurch, getChurches } from "@/lib/tenant/churches";
import { brandCssVars } from "@/lib/tenant/theme";
import "../../globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-source-serif",
  weight: "variable",
});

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
    title: { default: church.name, template: `%s · ${church.name}` },
    description: t("description", { church: church.name }),
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[church]/[locale]">) {
  const { church: slug, locale } = await params;
  const church = getChurch(slug);
  if (!church || !isLocale(locale)) notFound();

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${sourceSerif.variable} antialiased`}
      style={brandCssVars(church.brand) as CSSProperties}
    >
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
