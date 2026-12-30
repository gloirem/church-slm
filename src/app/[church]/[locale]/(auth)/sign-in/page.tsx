import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InstallApp } from "@/components/pwa/install-app";
import { getInstallLabels } from "@/components/pwa/install-labels";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { AuthShell, getSignInLabels } from "@/modules/auth/shell";
import { SIGN_IN_PROFILES } from "@/modules/auth/profiles";
import { SignInForm } from "@/modules/auth/sign-in-form";
import { isSupabaseConfigured } from "@/services/supabase/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("title"), robots: { index: false } };
}

export default async function SignInPage() {
  const [church, t, labels] = await Promise.all([getCurrentChurch(), getTranslations("auth"), getSignInLabels()]);

  return (
    <AuthShell
      title={t("title")}
      intro={t("intro", { church: church.name })}
      aside={
        <>
          <p className="text-body-sm text-white/75">{t("profiles.note")}</p>
          <Link
            href="/forgot-password"
            className="flex min-h-11 items-center self-start rounded-md wide-low:self-center text-body-sm font-semibold text-link hover:underline"
          >
            {t("forgot.link")}
          </Link>
          <Link href="/compte" className="flex min-h-11 items-center self-start rounded-md wide-low:self-center text-body-sm font-semibold text-link hover:underline">
            {t("member.noAccount")} {t("member.create")}
          </Link>
          <InstallApp labels={await getInstallLabels()} tone="dark" />
        </>
      }
    >
      {!isSupabaseConfigured() && (
        <Notice tone="pending" title={t("notConfiguredTitle")}>
          {t("notConfiguredBody")}
        </Notice>
      )}
      <SignInForm
        labels={labels}
        profilesLabel={t("profiles.title")}
        profilesPlaceholder={t("profiles.placeholder")}
        profiles={SIGN_IN_PROFILES.map((profile) => ({ key: profile.key, label: t(`profiles.${profile.key}`) }))}
      />
    </AuthShell>
  );
}
