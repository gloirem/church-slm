import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getCurrentChurch } from "@/lib/tenant/current";
import { AccountForm } from "@/modules/auth/account-form";
import { AuthShell } from "@/modules/auth/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.account");
  return { title: t("title"), robots: { index: false } };
}

const LINK = "flex min-h-11 items-center self-start rounded-md text-body-sm font-semibold text-link hover:underline";

/** "Créer mon compte", also for a forgotten password: the church answers with a personal link by WhatsApp. */
export default async function AccountPage() {
  const [church, t, auth] = await Promise.all([getCurrentChurch(), getTranslations("auth.account"), getTranslations("auth")]);
  return (
    <AuthShell
      title={t("title")}
      intro={t("intro", { church: church.name })}
      aside={
        <>
          <p className="text-body-sm text-white/80">{t("forgotten")}</p>
          {church.externalSite && church.joinForm && (
            <a href={`${church.externalSite}${church.joinForm}`} className={LINK}>{t("notMember")}</a>
          )}
          <Link href="/membre" className={LINK}>{auth("backToSignIn")}</Link>
        </>
      }
    >
      <AccountForm
        labels={{
          fields: { first_name: t("firstName"), last_name: t("lastName"), phone: t("phone") },
          phoneHelper: t("phoneHelper"),
          submit: t("submit"),
          submitting: t("submitting"),
          doneTitle: t("doneTitle"),
          done: t("done"),
          errors: { name: t("errors.name"), phone: t("errors.phone"), invalid: t("errors.invalid"), tooMany: t("errors.tooMany"), network: t("errors.network") },
        }}
      />
    </AuthShell>
  );
}
