import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { AuthShell, getSignInLabels } from "@/modules/auth/shell";
import { SignInForm } from "@/modules/auth/sign-in-form";
import { isSupabaseConfigured } from "@/services/supabase/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("title"), robots: { index: false } };
}

export default async function SignInPage() {
  const [church, t, labels] = await Promise.all([getCurrentChurch(), getTranslations("auth"), getSignInLabels()]);

  return (
    <AuthShell title={t("title")} intro={t("intro", { church: church.name })}>
      {!isSupabaseConfigured() && (
        <Notice tone="pending" title={t("notConfiguredTitle")}>
          {t("notConfiguredBody")}
        </Notice>
      )}
      <SignInForm labels={labels} />
      <Link
        href="/forgot-password"
        className="flex min-h-11 items-center self-start rounded-md text-body-sm font-semibold text-link hover:underline"
      >
        {t("forgot.link")}
      </Link>
    </AuthShell>
  );
}
