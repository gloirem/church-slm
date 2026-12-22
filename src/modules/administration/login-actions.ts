"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { churchForHost } from "@/lib/tenant/host";
import { loginPhone } from "@/modules/auth/phone";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext, type Failure } from "@/modules/members/context";
import { hashInvitationToken, newInvitationToken } from "@/modules/portal/tokens";
import { requestOrigin } from "@/modules/website/site-files";

/** The number an account signs in with; empty removes it. Whose number may change is decided by the database. */
export async function saveLoginPhone(profileId: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(profileId).success) return fail("invalid");
  const phone = String(formData.get("phone") ?? "").trim();
  if (phone && !loginPhone(phone)) return fail("invalid", { phone: "phoneInvalid" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("set_login_phone", { p_organization_id: context.organizationId, p_profile: profileId, p_phone: phone });
  if (error?.code === "23505") return fail("invalid", { phone: "phoneTaken" });
  if (error?.code === "23514") return fail("invalid", { phone: "phoneOnlyLogin" });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: profileId };
}

/** A link, valid 48 hours and once, that lets the person choose a new password. Shown once; only its hash is kept. */
export async function makePasswordLink(profileId: string, locale: string): Promise<{ ok: true; link: string } | Failure> {
  if (!UUID_SCHEMA.safeParse(profileId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  if (!church) return fail("signedOut");
  const token = newInvitationToken();
  const { error } = await context.supabase.rpc("create_password_link", { p_organization_id: context.organizationId, p_profile: profileId, p_token_hash: hashInvitationToken(token) });
  if (error) return failure(error);
  return { ok: true, link: `${requestOrigin(church, host)}${localizePath(isLocale(locale) ? locale : church.defaultLocale, `/reset-password/${token}`)}` };
}
