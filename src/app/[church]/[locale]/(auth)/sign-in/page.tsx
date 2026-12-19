import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ChurchLogo } from "@/components/layout/church-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getProfile } from "@/modules/website/repository";
import { SignInForm } from "@/modules/auth/sign-in-form";
import { isSupabaseConfigured } from "@/services/supabase/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("title"), robots: { index: false } };
}

export default async function SignInPage() {
  const [church, locale, t, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("auth"),
    getTranslations("common"),
  ]);
  const { logo } = await getProfile(church.slug, locale);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-6">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="flex min-h-11 items-center rounded-md text-body-sm font-semibold text-brand hover:underline"
        >
          ← {t("backToSite")}
        </Link>
        <LanguageSwitcher
          label={common("language")}
          names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
        />
      </div>

      <Card className="flex flex-col gap-6 p-6 md:p-8">
        <div className="flex flex-col gap-3">
          <ChurchLogo logo={logo} shortName={church.shortName} />
          <h1 className="text-h1 font-semibold">{t("title")}</h1>
          <p className="text-body text-neutral-600">{t("intro", { church: church.name })}</p>
        </div>

        {!isSupabaseConfigured() && (
          <Notice tone="pending" title={t("notConfiguredTitle")}>
            {t("notConfiguredBody")}
          </Notice>
        )}

        <SignInForm
          labels={{
            email: t("email"),
            password: t("password"),
            submit: t("submit"),
            submitting: t("submitting"),
            errors: {
              emailRequired: t("errors.emailRequired"),
              emailInvalid: t("errors.emailInvalid"),
              passwordRequired: t("errors.passwordRequired"),
              notConfigured: t("notConfiguredBody"),
              invalidCredentials: t("errors.invalidCredentials"),
              network: t("errors.network"),
            },
          }}
        />
      </Card>
    </main>
  );
}
