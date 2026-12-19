import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { signOut } from "@/modules/auth/actions";
import { AcceptInvitationButton, AuthForm } from "@/modules/auth/auth-form";
import { AuthShell, getAuthFormLabels, getSignInLabels } from "@/modules/auth/shell";
import { SignInForm } from "@/modules/auth/sign-in-form";
import { isInvitationToken } from "@/modules/portal/model";
import { createSupabaseServerClient } from "@/services/supabase/server";

type Props = PageProps<"/[church]/[locale]/invitation/[token]">;

/** Rendered on request: what it shows depends on who is signed in. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.invitation");
  return { title: t("title"), robots: { index: false } };
}

/**
 * Where an invitation link opens. The page knows nothing about the invitation
 * itself (no anonymous lookup exists): the person creates a login or signs in,
 * and the database then accepts or refuses the token for their confirmed
 * e-mail address.
 */
export default async function InvitationPage({ params }: Props) {
  const [{ token }, church, locale, t] = await Promise.all([
    params,
    getCurrentChurch(),
    getCurrentLocale(),
    getTranslations("auth"),
  ]);
  if (!isInvitationToken(token)) notFound();

  const supabase = await createSupabaseServerClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data?.claims : null;
  const email = typeof claims?.email === "string" ? claims.email : null;

  if (!supabase) {
    return (
      <AuthShell title={t("invitation.title")} intro={t("invitation.intro", { church: church.name })}>
        <Notice tone="pending" title={t("notConfiguredTitle")}>
          {t("notConfiguredBody")}
        </Notice>
      </AuthShell>
    );
  }

  if (claims?.sub) {
    const labels = await getAuthFormLabels(t("invitation.accept"), t("invitation.accepting"));
    return (
      <AuthShell title={t("invitation.title")} intro={t("invitation.intro", { church: church.name })}>
        <p className="text-body text-neutral-900">{t("invitation.signedInAs", { email: email ?? "—" })}</p>
        <AcceptInvitationButton token={token} labels={labels} />
        <form action={signOut} className="flex flex-col gap-2 border-t border-neutral-200 pt-4">
          <input type="hidden" name="locale" value={locale} />
          <p className="text-body-sm text-neutral-600">{t("invitation.wrongAccount")}</p>
          <Button type="submit" variant="secondary" className="w-full">
            {t("invitation.signOut")}
          </Button>
        </form>
      </AuthShell>
    );
  }

  const [labels, signInLabels] = await Promise.all([
    getAuthFormLabels(t("invitation.create"), t("invitation.creating"), true),
    getSignInLabels(),
  ]);
  return (
    <AuthShell title={t("invitation.title")} intro={t("invitation.intro", { church: church.name })}>
      <Notice tone="info">{t("invitation.sameEmail")}</Notice>
      <AuthForm kind="signUp" token={token} labels={labels} />
      <details className="rounded-md border border-neutral-200 p-4">
        <summary className="cursor-pointer text-body font-semibold text-neutral-900">{t("invitation.haveAccount")}</summary>
        <div className="mt-4">
          <SignInForm labels={signInLabels} next={`/invitation/${token}`} />
        </div>
      </details>
    </AuthShell>
  );
}
