"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { churchForHost } from "@/lib/tenant/host";
import { profileHome } from "./profiles";
import { isInvitationToken, landingPath, MEMBER_HOME, safeNextPath, STAFF_HOME } from "@/modules/portal/model";
import { requestOrigin } from "@/modules/website/site-files";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { isInternalEmail } from "./phone";
import { forgotSchema, resetSchema, signUpSchema, type AuthFormError, type AuthFormResult } from "./schemas";
import { signInSchema } from "./sign-in-schema";
import { lookupOrganization } from "@/services/supabase/lookups";

export type SignInError = "notConfigured" | "invalidCredentials" | "tooMany" | "network";
type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

function localized(locale: unknown, path: string): string {
  return localizePath(isLocale(locale) ? locale : "fr", path);
}

/** Church of the request host. The host decides, never the form. */
async function requestChurch() {
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  return church ? { church, origin: requestOrigin(church, host) } : null;
}

/** Staff land in the workspace, members in their own space. When in doubt: the workspace, as before. */
async function landing(supabase: Client, profile?: unknown): Promise<string> {
  const request = await requestChurch();
  if (!request) return STAFF_HOME;
  const { data: organizations } = await lookupOrganization(request.church.slug);
  const organizationId = organizations?.[0]?.id;
  if (!organizationId) return STAFF_HOME;
  // The client that has just signed in, so the fresh session is certainly the one asking.
  const { data, error } = await supabase.rpc("my_permissions", { org_id: organizationId });
  if (error) return STAFF_HOME;
  return profileHome(profile, data?.length ?? 0) ?? landingPath(data?.length ?? 0);
}

/** Address the authentication service sends the person back to from an e-mail. */
async function confirmUrl(locale: string, next: string): Promise<string | null> {
  const request = await requestChurch();
  if (!request) return null;
  return `${request.origin}${localized(locale, "/auth/confirm")}?next=${encodeURIComponent(next)}`;
}

/** Maps the authentication service's answer to a message key. Details stay on the server. */
function authError(error: { code?: string; status?: number; message?: string }): AuthFormError {
  console.error("[auth]", error.code, error.status);
  if (error.code === "weak_password") return "passwordWeak";
  if (error.code === "same_password") return "samePassword";
  if (error.code === "email_address_not_authorized") return "emailNotSent";
  if (error.status === 429 || error.code?.startsWith("over_")) return "tooMany";
  if (error.code === "session_not_found" || error.code === "reauthentication_needed") return "linkExpired";
  return !error.status || error.status >= 500 ? "network" : "failed";
}

/**
 * Signs in with a password and an e-mail address or a telephone number. For a
 * number, the database names the account only when the password is right. Returns an error key, or redirects on
 * success: to `next` when it is a known path of the application, otherwise to
 * the workspace (staff) or the member's own space. Never reports success
 * without Supabase's confirmation.
 */
export async function signIn(
  locale: string,
  values: unknown,
  next?: string,
  profile?: string,
): Promise<{ error: SignInError } | undefined> {
  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) return { error: "invalidCredentials" };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "notConfigured" };

  try {
    let email = parsed.data.login;
    if (!email.includes("@")) {
      const { data, error } = await supabase.rpc("phone_login", { p_phone: email, p_password: parsed.data.password });
      if (error) return { error: "network" };
      const answer = data as { status: string; email?: string } | null;
      if (answer?.status === "locked") return { error: "tooMany" };
      if (answer?.status !== "ok" || !answer.email) return { error: "invalidCredentials" };
      email = answer.email;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password: parsed.data.password });
    if (error) return { error: error.status === 400 ? "invalidCredentials" : "network" };
  } catch {
    return { error: "network" };
  }
  redirect(localized(locale, safeNextPath(next) ?? (await landing(supabase, profile))));
}

export async function signOut(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  redirect(localized(formData.get("locale"), "/sign-in"));
}

/**
 * Sends the "choose a new password" e-mail. The answer is the same whether or
 * not an account exists for the address.
 */
export async function requestPasswordReset(locale: string, values: unknown): Promise<AuthFormResult> {
  const parsed = forgotSchema.safeParse(values);
  if (!parsed.success) return { error: "invalid" };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "notConfigured" };
  // The church's own sender, when it is set up: the link goes to the account's address, whatever was typed.
  const request = await requestChurch();
  if (request) {
    const { data, error } = await supabase.rpc("request_password_mail", { p_organization_slug: request.church.slug, p_email: parsed.data.email });
    if (error?.code === "54000") return { error: "tooMany" };
    if (data === "sent") return { notice: "sent" };
  }
  const redirectTo = await confirmUrl(locale, "/reset-password");
  if (!redirectTo) return { error: "failed" };

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo });
    if (error) {
      const key = authError(error);
      if (key === "tooMany" || key === "emailNotSent" || key === "network") return { error: key };
    }
  } catch {
    return { error: "network" };
  }
  return { notice: "sent" };
}

/** Sets a new password for the signed-in person (the e-mail link signs them in first). */
export async function updatePassword(locale: string, values: unknown): Promise<AuthFormResult> {
  const parsed = resetSchema.safeParse(values);
  if (!parsed.success) return { error: "invalid" };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "notConfigured" };

  try {
    const { data: claims } = await supabase.auth.getClaims();
    if (!claims?.claims.sub) return { error: "linkExpired" };
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) return { error: authError(error) };
  } catch {
    return { error: "network" };
  }
  redirect(localized(locale, await landing(supabase)));
}

/**
 * Creates the login of an invited person. The invitation itself is redeemed by
 * the database (`accept_invitation`) once the e-mail address is confirmed: right
 * away when the service confirms on sign-up, otherwise after the e-mail link.
 */
export async function signUpForInvitation(locale: string, token: string, values: unknown): Promise<AuthFormResult> {
  if (!isInvitationToken(token)) return { error: "invitationInvalid" };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "notConfigured" };
  // An invitation sent to a telephone number knows its own internal address.
  const invited = await phoneInvitation(token);
  const parsed = (invited ? resetSchema : signUpSchema).safeParse(values);
  if (!parsed.success) return { error: "invalid" };
  const email = invited?.email ?? ("email" in parsed.data ? String(parsed.data.email) : "");
  if (!invited && isInternalEmail(email)) return { error: "invalid" };
  // Checked before the account is made: a used link, or another address, would leave an account that opens nothing.
  const invitation = await invitationState(token, email);
  if (!invitation) return { error: "network" };
  if (invitation.state !== "open") return { error: "invitationUsed" };
  if (!invitation.email_ok) return { error: "invitationInvalid" };
  const emailRedirectTo = await confirmUrl(locale, `/invitation/${token}`);
  if (!emailRedirectTo) return { error: "failed" };

  let signedIn = false;
  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password: parsed.data.password,
      options: { emailRedirectTo },
    });
    if (error) return { error: authError(error) };
    signedIn = Boolean(data.session);
  } catch {
    return { error: "network" };
  }
  if (!signedIn) return { notice: "checkEmail" };

  const redeemed = await redeemInvitation(supabase, token);
  if (redeemed.error) return { error: "invitationInvalid" };
  redirect(localized(locale, redeemed.landing ?? MEMBER_HOME));
}

export interface InvitationState {
  state: "open" | "used" | "expired" | "unknown";
  /** The signed-in account is the one this link created. */
  mine: boolean;
  phone_end: string | null;
  email_ok: boolean;
}

/** Whether a link can still create an account. Null when the database did not answer. */
export async function invitationState(token: string, email?: string): Promise<InvitationState | null> {
  if (!isInvitationToken(token)) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("invitation_state", { p_token: token, ...(email ? { p_email: email } : {}) });
  return error ? null : (data as unknown as InvitationState | null);
}

/** The number behind an invitation sent by telephone; null for an ordinary one. */
export async function phoneInvitation(token: string): Promise<{ phone: string; email: string } | null> {
  if (!isInvitationToken(token)) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data } = await supabase.rpc("invitation_phone", { p_token: token });
  return (data as { phone: string; email: string } | null) ?? null;
}

/**
 * New password from a link made by the church office (Comptes). The server
 * function checks the link and changes the password; then the person is signed in.
 */
export async function setPasswordByLink(locale: string, token: string, values: unknown): Promise<AuthFormResult> {
  if (!isInvitationToken(token)) return { error: "linkExpired" };
  const parsed = resetSchema.safeParse(values);
  if (!parsed.success) return { error: "invalid" };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "notConfigured" };
  try {
    const { data, error } = await supabase.functions.invoke<{ email?: string; error?: AuthFormError }>("password-link", { body: { token, password: parsed.data.password } });
    if (error || !data) return { error: "network" };
    if (!data.email) return { error: data.error ?? "failed" };
    const signedIn = await supabase.auth.signInWithPassword({ email: data.email, password: parsed.data.password });
    if (signedIn.error) return { error: "failed" };
  } catch {
    return { error: "network" };
  }
  redirect(localized(locale, await landing(supabase)));
}

/**
 * An invitation link is either an Academy one (external student or instructor,
 * no church role) or a church one. The Academy is tried first: it answers null
 * when the token is not one of its own, and the church invitation is redeemed.
 */
async function redeemInvitation(supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>, token: string): Promise<{ error: boolean; landing?: string }> {
  const academy = await supabase.rpc("academy_accept_invitation", { p_token: token });
  if (academy.error) {
    console.error("[auth] academy_accept_invitation", academy.error.code);
    return { error: true };
  }
  if (academy.data === "student") return { error: false, landing: "/me/academy" };
  if (academy.data === "instructor") return { error: false, landing: "/me/teach" };
  const { error } = await supabase.rpc("accept_invitation", { p_token: token });
  if (error) console.error("[auth] accept_invitation", error.code);
  return { error: Boolean(error) };
}

/** Redeems an invitation for the signed-in person. The database checks the token, the e-mail address and the expiry. */
export async function acceptInvitation(locale: string, token: string): Promise<AuthFormResult> {
  if (!isInvitationToken(token)) return { error: "invitationInvalid" };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "notConfigured" };
  let target: string | undefined;
  try {
    const redeemed = await redeemInvitation(supabase, token);
    if (redeemed.error) return { error: "invitationInvalid" };
    target = redeemed.landing;
  } catch {
    return { error: "network" };
  }
  redirect(localized(locale, target ?? (await landing(supabase))));
}
