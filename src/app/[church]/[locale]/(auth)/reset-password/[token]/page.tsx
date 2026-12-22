import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthForm } from "@/modules/auth/auth-form";
import { AuthShell, getAuthFormLabels } from "@/modules/auth/shell";
import { isInvitationToken } from "@/modules/portal/model";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.reset");
  return { title: t("title"), robots: { index: false } };
}

/** New password from a link made by the church office, for people who sign in with a telephone number. */
export default async function PasswordLinkPage({ params }: PageProps<"/[church]/[locale]/reset-password/[token]">) {
  const [{ token }, t] = await Promise.all([params, getTranslations("auth")]);
  if (!isInvitationToken(token)) notFound();
  const labels = await getAuthFormLabels(t("reset.submit"), t("reset.submitting"));
  return (
    <AuthShell title={t("reset.title")} intro={t("reset.intro")}>
      <AuthForm kind="link" token={token} labels={labels} />
    </AuthShell>
  );
}
