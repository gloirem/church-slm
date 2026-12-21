import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ChurchLogo } from "@/components/layout/church-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { getProfile } from "@/modules/website/repository";
import { AUTH_FIELD_ERRORS, AUTH_FORM_ERRORS, AUTH_NOTICES, PASSWORD_MIN } from "./schemas";
import type { AuthFormLabels } from "./auth-form";
import type { SignInLabels } from "./sign-in-form";
import { Waves } from "./waves";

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
    <main className="auth-dark on-dark relative isolate flex min-h-dvh w-full flex-1 flex-col overflow-hidden" style={{ background: "#030504" }}>
      <Waves />
      <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 md:px-8">
        <Link href="/" className="flex min-h-11 items-center rounded-full px-3 text-body-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white">
          ← {t("backToSite")}
        </Link>
        <LanguageSwitcher
          label={common("language")}
          names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
        />
      </div>
      <div className="relative z-10 flex flex-1 items-center justify-center px-4 pb-10">
        <div className="auth-glass flex w-full max-w-[26rem] flex-col gap-6 rounded-[34px] px-6 py-8 md:px-9 md:py-10">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-[4.25rem] items-center justify-center overflow-hidden rounded-full bg-white/95 p-1 shadow-[0_10px_34px_-8px_rgb(34_197_94/0.7)] ring-1 ring-white/30">
              <ChurchLogo logo={logo} shortName={church.shortName} className="size-14" />
            </span>
            <h1 className="text-h1 font-semibold text-white">{title}</h1>
            {intro && <p className="text-body-sm text-white/65">{intro}</p>}
          </div>
          {children}
        </div>
      </div>
      <p className="relative z-10 pb-5 text-center text-caption text-white/40">EYANO Church OS · Powered by Eyano Tech</p>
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
