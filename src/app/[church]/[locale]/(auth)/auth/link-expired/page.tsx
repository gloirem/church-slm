import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { AuthShell } from "@/modules/auth/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.expired");
  return { title: t("title"), robots: { index: false } };
}

/** Where an e-mail link lands when it was already used, is too old, or was opened in another browser. */
export default async function LinkExpiredPage() {
  const t = await getTranslations("auth");

  return (
    <AuthShell title={t("expired.title")}>
      <Notice tone="pending">{t("expired.body")}</Notice>
      <div className="flex flex-col gap-3">
        <Link href="/sign-in" className={buttonClasses("primary", "w-full")}>
          {t("submit")}
        </Link>
        <Link href="/forgot-password" className={buttonClasses("secondary", "w-full")}>
          {t("forgot.link")}
        </Link>
      </div>
    </AuthShell>
  );
}
