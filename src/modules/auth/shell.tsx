import { getTranslations } from "next-intl/server";
import type { CSSProperties, ReactNode } from "react";
import { ChurchLogo } from "@/components/layout/church-logo";
import { PoweredBy } from "@/components/layout/eyano-tech-logo";
import { LanguageSwitcher } from "@/components/layout/language-switcher";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { signInLook, SIGN_IN_BACKGROUND } from "@/modules/appearance/model";
import { getAppearance } from "@/modules/appearance/queries";
import { getProfile } from "@/modules/website/repository";
import { AUTH_FIELD_ERRORS, AUTH_FORM_ERRORS, AUTH_NOTICES, PASSWORD_MIN } from "./schemas";
import type { AuthFormLabels } from "./auth-form";
import type { SignInLabels } from "./sign-in-form";
import { Waves } from "./waves";

/**
 * Frame of the pages around sign-in: back to the site, language, the church's
 * logo, one card. Lines, button and links take the church's colours.
 * On a tablet held sideways the card has two columns, so the form fits the
 * screen: logo, title and `aside` (help, links) on the left, the form on the right.
 */
export async function AuthShell({ title, intro, aside, children }: { title: string; intro?: string; aside?: ReactNode; children: ReactNode }) {
  const [church, locale, t, common] = await Promise.all([
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("auth"),
    getTranslations("common"),
  ]);
  const [{ logo }, appearance] = await Promise.all([getProfile(church.slug, locale), getAppearance(church.slug)]);
  const look = signInLook(appearance.settings, church.staff?.theme);
  const backClass = "flex min-h-11 items-center rounded-full px-3 text-body-sm font-semibold text-white/85 hover:bg-white/10 hover:text-white";

  return (
    <main
      className="auth-dark on-dark relative isolate flex min-h-dvh w-full flex-1 flex-col overflow-hidden"
      style={{ ...look.style, background: SIGN_IN_BACKGROUND } as CSSProperties}
    >
      <Waves upper={look.upper} lower={look.lower} glow={look.glow} />
      <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 md:px-8 wide-low:py-1.5">
        {church.externalSite ? (
          <a href={church.externalSite} className={backClass}>
            ← {t("backToSite")}
          </a>
        ) : (
          <Link href="/" className={backClass}>
            ← {t("backToSite")}
          </Link>
        )}
        <LanguageSwitcher
          label={common("language")}
          names={{ fr: common("languageNames.fr"), en: common("languageNames.en") }}
        />
      </div>
      <div className="relative z-10 flex flex-1 items-center justify-center px-4 pb-10 wide-low:pb-3">
        <div className="auth-glass flex w-full max-w-[26rem] flex-col gap-6 rounded-[34px] px-6 py-8 md:px-9 md:py-10 wide-low:grid wide-low:max-w-[54rem] wide-low:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] wide-low:grid-rows-[auto_1fr] wide-low:gap-x-10 wide-low:gap-y-4 wide-low:p-7">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-[4.25rem] items-center justify-center overflow-hidden rounded-full bg-white/95 p-1 shadow-[0_10px_34px_-8px_var(--auth-halo)] ring-1 ring-white/30">
              <ChurchLogo logo={logo} shortName={church.shortName} className="size-14" />
            </span>
            <h1 className="text-h1 font-semibold text-white">{title}</h1>
            {intro && <p className="text-body-sm text-white/80">{intro}</p>}
          </div>
          <div className="flex flex-col gap-6 wide-low:col-start-2 wide-low:row-span-2 wide-low:row-start-1 wide-low:border-l wide-low:border-white/10 wide-low:pl-10">{children}</div>
          {aside && <div className="flex flex-col gap-4 wide-low:col-start-1 wide-low:row-start-2 wide-low:items-center wide-low:gap-2 wide-low:text-center">{aside}</div>}
        </div>
      </div>
      {church.supportEmail && (
        <p className="relative z-10 px-4 text-center text-body-sm text-white/75">
          {t("support")}{" "}
          <a href={`mailto:${church.supportEmail}`} className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4">{church.supportEmail}</a>
        </p>
      )}
      <PoweredBy className="relative z-10 px-4 pb-5 text-white/75 wide-low:pb-3" />
    </main>
  );
}

/** `firstPassword`: the person has no password yet (account creation), so the field is not called "new". */
export async function getAuthFormLabels(submit: string, submitting: string, firstPassword = false): Promise<AuthFormLabels> {
  const t = await getTranslations("auth");
  return {
    fields: { email: t("email"), password: t(firstPassword ? "password" : "newPassword"), confirm: t("confirmPassword") },
    reveal: { show: t("showPassword"), hide: t("hidePassword") },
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
    login: t("login"),
    password: t("password"),
    reveal: { show: t("showPassword"), hide: t("hidePassword") },
    submit: t("submit"),
    submitting: t("submitting"),
    errors: {
      loginRequired: t("errors.loginRequired"),
      loginInvalid: t("errors.loginInvalid"),
      passwordRequired: t("errors.passwordRequired"),
      notConfigured: t("notConfiguredBody"),
      invalidCredentials: t("errors.invalidCredentials"),
      tooMany: t("errors.tooManyTries"),
      network: t("errors.network"),
    },
  };
}
