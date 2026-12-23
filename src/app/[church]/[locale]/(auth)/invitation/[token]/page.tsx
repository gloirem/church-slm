import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { getCurrentChurch, getCurrentLocale } from "@/lib/tenant/current";
import { invitationState, phoneInvitation, signOut } from "@/modules/auth/actions";
import { AcceptInvitationButton, AuthForm } from "@/modules/auth/auth-form";
import { isInternalEmail, showPhone } from "@/modules/auth/phone";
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
 * Where an invitation link opens. The page asks only whether the link still
 * works: the person creates a login or signs in, and the database then accepts
 * or refuses the token for their confirmed e-mail address.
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
  const email = typeof claims?.email === "string" && !isInternalEmail(claims.email) ? claims.email : null;

  if (!supabase) {
    return (
      <AuthShell title={t("invitation.title")} intro={t("invitation.intro", { church: church.name })}>
        <Notice tone="pending" title={t("notConfiguredTitle")}>
          {t("notConfiguredBody")}
        </Notice>
      </AuthShell>
    );
  }

  // A link works once. Opened again, on another device for instance, it leads to the sign-in.
  const invitation = await invitationState(token);
  if (invitation?.mine) redirect(`/${locale}/start`);
  if (invitation && invitation.state !== "open") {
    return (
      <AuthShell title={t(`invitation.${invitation.state === "used" ? "usedTitle" : "closedTitle"}`)} intro={t(`invitation.${invitation.state === "used" ? "usedIntro" : "closedIntro"}`)}>
        {invitation.state === "used" && <Notice tone="info">{invitation.phone_end ? t("invitation.usedPhone", { digits: invitation.phone_end }) : t("invitation.usedEmail")}</Notice>}
        <SignInForm labels={await getSignInLabels()} />
        <p className="text-body-sm text-white/80">{t("invitation.usedHelp")}</p>
      </AuthShell>
    );
  }

  if (claims?.sub) {
    const labels = await getAuthFormLabels(t("invitation.accept"), t("invitation.accepting"));
    return (
      <AuthShell title={t("invitation.title")} intro={t("invitation.intro", { church: church.name })}>
        {email && <p className="text-body text-white">{t("invitation.signedInAs", { email })}</p>}
        <AcceptInvitationButton token={token} labels={labels} />
        <form action={signOut} className="flex flex-col gap-2 border-t border-neutral-200 pt-4">
          <input type="hidden" name="locale" value={locale} />
          <p className="text-body-sm text-white/80">{t("invitation.wrongAccount")}</p>
          <Button type="submit" variant="secondary" className="w-full">
            {t("invitation.signOut")}
          </Button>
        </form>
      </AuthShell>
    );
  }

  const [labels, signInLabels, invited] = await Promise.all([
    getAuthFormLabels(t("invitation.create"), t("invitation.creating"), true),
    getSignInLabels(),
    phoneInvitation(token),
  ]);
  return (
    <AuthShell title={t("invitation.title")} intro={t("invitation.intro", { church: church.name })}>
      <Notice tone="info">{invited ? t("invitation.samePhone", { phone: showPhone(invited.phone) }) : t("invitation.sameEmail")}</Notice>
      <AuthForm kind={invited ? "phone" : "signUp"} token={token} labels={labels} />
      <details className="rounded-md border border-neutral-200 p-4">
        <summary className="cursor-pointer text-body font-semibold text-white">{t("invitation.haveAccount")}</summary>
        <div className="mt-4">
          <SignInForm labels={signInLabels} next={`/invitation/${token}`} />
        </div>
      </details>
    </AuthShell>
  );
}
