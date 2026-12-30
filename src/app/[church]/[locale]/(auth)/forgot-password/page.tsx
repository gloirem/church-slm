import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AuthForm } from "@/modules/auth/auth-form";
import { AuthShell, getAuthFormLabels } from "@/modules/auth/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.forgot");
  return { title: t("title"), robots: { index: false } };
}

/** "I forgot my password": sends a link to choose a new one. */
export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth");
  const labels = await getAuthFormLabels(t("forgot.submit"), t("forgot.submitting"));

  return (
    <AuthShell title={t("forgot.title")} intro={t("forgot.intro")}>
      <AuthForm kind="forgot" labels={labels} />
      <p className="text-body-sm text-white/80">{t("forgot.byPhone")}</p>
      <Link href="/compte" className="flex min-h-11 items-center self-start rounded-md text-body-sm font-semibold text-link hover:underline">
        {t("forgot.askLink")}
      </Link>
      <Link
        href="/sign-in"
        className="flex min-h-11 items-center self-start rounded-md text-body-sm font-semibold text-link hover:underline"
      >
        {t("backToSignIn")}
      </Link>
    </AuthShell>
  );
}
