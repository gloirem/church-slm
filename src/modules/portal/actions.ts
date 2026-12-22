"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { churchForHost } from "@/lib/tenant/host";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { invitationContact, invitedPhone } from "@/modules/auth/invitation-contact";
import { showPhone } from "@/modules/auth/phone";
import { fail, failure, readForm, staffContext, type Failure } from "@/modules/members/context";
import { inviteSchema, myContactSchema } from "@/modules/members/schemas";
import { requestOrigin } from "@/modules/website/site-files";
import { emailInvitation } from "@/modules/comms/invitation-email";
import { hashInvitationToken, newInvitationToken } from "./tokens";

const fieldErrors = (error: { issues: { path: PropertyKey[]; message: string }[] }) =>
  Object.fromEntries(error.issues.map((issue) => [String(issue.path[0]), issue.message]));

/**
 * The signed-in person updates their own contact details. The row is found by
 * their login, never by an id from the form, so a staff member using this
 * screen changes their own record only.
 */
export async function updateMyContact(formData: FormData): Promise<ActionResult> {
  const parsed = myContactSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: claims } = await context.supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return fail("signedOut");

  const saved = await context.supabase
    .from("persons")
    .update(parsed.data)
    .eq("organization_id", context.organizationId)
    .eq("profile_id", userId)
    .is("archived_at", null)
    .select("id")
    .maybeSingle();
  if (saved.error) return failure(saved.error);
  if (!saved.data) return fail("notAllowed");
  refresh();
  return { ok: true, id: saved.data.id };
}

export type InviteResult = { ok: true; link: string; email: string; emailed: boolean | null; phone: string | null } | Failure;

/**
 * Invites a person of the register to their own space. Creates the secret
 * link, stores only its hash, and returns the link once so that the inviter
 * can pass it on. An earlier open invitation for the same person is withdrawn
 * first. Who may invite, and for whom, is decided by the database
 * (`invitations_insert`: the right to grant the role, and `persons.edit` for
 * the person).
 */
export async function inviteToPortal(personId: string, locale: string, formData: FormData): Promise<InviteResult> {
  if (!UUID_SCHEMA.safeParse(personId).success) return fail("invalid");
  const parsed = inviteSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  const { data: claims } = await context.supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!church || !userId) return fail("signedOut");

  const role = await context.supabase.from("roles").select("id").eq("code", "member").is("organization_id", null).maybeSingle();
  if (role.error) return failure(role.error);
  if (!role.data) return fail("failed");

  const withdrawn = await context.supabase
    .from("invitations")
    .update({ status: "revoked" })
    .eq("organization_id", context.organizationId)
    .eq("person_id", personId)
    .eq("status", "pending");
  if (withdrawn.error) return failure(withdrawn.error);

  const token = newInvitationToken();
  const created = await context.supabase.from("invitations").insert({
    organization_id: context.organizationId,
    ...invitationContact(parsed.data.email),
    role_id: role.data.id,
    scope_type: "organization",
    person_id: personId,
    token_hash: hashInvitationToken(token),
    invited_by: userId,
  });
  if (created.error) return failure(created.error);

  const path = localizePath(isLocale(locale) ? locale : church.defaultLocale, `/invitation/${token}`);
  const link = `${requestOrigin(church, host)}${path}`;
  const phone = invitedPhone(parsed.data.email);
  const emailed = !phone && formData.get("by_email") === "on" ? await emailInvitation(context.supabase, "staff", token, link) : null;
  refresh();
  return { ok: true, link, email: phone ? showPhone(phone) : parsed.data.email, emailed, phone };
}

/** Withdraws an open invitation: its link stops working. */
export async function revokePortalInvitation(invitationId: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(invitationId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const revoked = await context.supabase
    .from("invitations")
    .update({ status: "revoked" })
    .eq("id", invitationId)
    .eq("organization_id", context.organizationId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (revoked.error) return failure(revoked.error);
  if (!revoked.data) return fail("notAllowed");
  refresh();
  return { ok: true, id: revoked.data.id };
}
