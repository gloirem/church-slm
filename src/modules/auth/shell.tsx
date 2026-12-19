import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ChurchLogo } from "@/components/layout/church-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getProfile } from "@/modules/website/repository";
import { AUTH_FIELD_ERRORS, AUTH_FORM_ERRORS, AUTH_NOTICES, PASSWORD_MIN } from "./schemas";
import type { AuthFormLabels } from "./auth-form";
import type { SignInLabels } from "./sign-in-form";

/** Frame of the pages around sign-in: back to the site, language, the church's logo, one card. */
export async function AuthShell({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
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
          className="flex min-h-11 items-center rounded-md text-body-sm font-semibold text-link hover:underline"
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
          <h1 className="text-h1 font-semibold">{title}</h1>
          {intro && <p className="text-body text-neutral-600">{intro}</p>}
        </div>
        {children}
      </Card>
    </main>
  );
}

/** `firstPassword`: the person has no password yet (account creation), so the field is not called "new". */
export async function getAuthFormLabels(submit: string, submitting: string, firstPassword = false): Promise<AuthFormLabels> {
  const t = await getTranslations("auth");
  return {
    fields: { email: t("email"), password: t(firstPassword ? "password" : "newPassword"), confirm: t("confirmPassword") },
    passwordHelper: t("passwordHelper", { min: PASSWORD_MIN }),
    submit,
    submitting,
    errors: Object.fromEntries(
      [...AUTH_FIELD_ERRORS, ...AUTH_FORM_ERRORS].map((key) => [
        key,
        key === "notConfigured" ? t("notConfiguredBody") : t(`errors.${key}`, { min: PASSWORD_MIN }),
      ]),
    ),
    notices: Object.fromEntries(AUTH_NOTICES.map((key) => [key, t(`notices.${key}`)])),
  };
}

export async function getSignInLabels(): Promise<SignInLabels> {
  const t = await getTranslations("auth");
  return {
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
  };
}
