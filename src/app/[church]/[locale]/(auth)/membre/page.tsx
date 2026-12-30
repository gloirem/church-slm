import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { InstallApp } from "@/components/pwa/install-app";
import { getInstallLabels } from "@/components/pwa/install-labels";
import { buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { AuthShell, getSignInLabels } from "@/modules/auth/shell";
import { SignInForm } from "@/modules/auth/sign-in-form";
import { MEMBER_HOME } from "@/modules/portal/model";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.member");
  // Installed from here, the app always opens the members' side.
  return { title: t("title"), robots: { index: false }, manifest: "/manifest.webmanifest?espace=membre" };
}

/** The members' own way in: no list of posts, the install card first, and "Créer mon compte". */
export default async function MemberSignInPage() {
  const [church, t, auth, labels, install] = await Promise.all([getCurrentChurch(), getTranslations("auth.member"), getTranslations("auth"), getSignInLabels(), getInstallLabels()]);
  return (
    <AuthShell
      title={t("title")}
      intro={t("intro", { church: church.name })}
      aside={
        <>
          <p className="border-t border-white/15 pt-5 text-center text-body-sm text-white/80">{t("noAccount")}</p>
          <Link href="/compte" className={buttonClasses("secondary", "w-full")}>{t("create")}</Link>
          <Link href="/compte" className="flex min-h-11 items-center self-center rounded-md text-body-sm font-semibold text-link hover:underline">{auth("forgot.link")}</Link>
        </>
      }
    >
      <InstallApp labels={install} tone="dark" />
      <SignInForm labels={labels} next={MEMBER_HOME} />
    </AuthShell>
  );
}
