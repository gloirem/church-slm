import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/modules/auth/auth-form";
import { AuthShell, getAuthFormLabels } from "@/modules/auth/shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.reset");
  return { title: t("title"), robots: { index: false } };
}

/**
 * "Choose a new password". The e-mail link has signed the person in before
 * this page opens; without a session the server refuses and says the link is
 * no longer valid.
 */
export default async function ResetPasswordPage() {
  const t = await getTranslations("auth");
  const labels = await getAuthFormLabels(t("reset.submit"), t("reset.submitting"));

  return (
    <AuthShell title={t("reset.title")} intro={t("reset.intro")}>
      <AuthForm kind="reset" labels={labels} />
    </AuthShell>
  );
}
