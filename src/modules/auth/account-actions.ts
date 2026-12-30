"use server";

import { refresh } from "next/cache";
import type { Json } from "@/services/supabase/types";
import { getRequestChurch } from "@/lib/tenant/request";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext } from "@/modules/members/context";
import { inviteToPortal } from "@/modules/portal/actions";
import { makePasswordLink } from "@/modules/administration/login-actions";
import { createSupabasePublicClient } from "@/services/supabase/public";
import { accountSchema } from "./account-schema";
import { loginPhone } from "./phone";

export type AccountResult = { ok: true } | { ok: false; error: "invalid" | "tooMany" | "network"; fields?: Record<string, string> };

/**
 * "Créer mon compte", and "j'ai oublié mon mot de passe" for people without an
 * e-mail address. It opens nothing: the office sends the link to the number on
 * the member's record. The answer never says whether the person is known.
 */
export async function requestAccount(formData: FormData): Promise<AccountResult> {
  const parsed = accountSchema.safeParse(Object.fromEntries([...formData.entries()].filter((entry) => typeof entry[1] === "string")));
  if (!parsed.success) return { ok: false, error: "invalid", fields: Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])) };
  const [church, supabase] = [await getRequestChurch(), createSupabasePublicClient()];
  if (!church || !supabase) return { ok: false, error: "network" };
  const { error } = await supabase.rpc("request_account", { p_organization_slug: church.slug, p: parsed.data as Json });
  if (!error) return { ok: true };
  if (error.code === "54000") return { ok: false, error: "tooMany" };
  if (error.code === "22023") return { ok: false, error: "invalid" };
  console.error("[account request]", error.code, error.message);
  return { ok: false, error: "network" };
}

export type AccountLink = { ok: true; link: string; phone: string } | { ok: false; error: string };

/**
 * The office answers a request: an invitation, or a link for a new password when
 * the person has an account already. The record is read again here, so the link
 * always goes to the number written on it, never to one from the page.
 */
export async function sendAccountLink(requestId: string, locale: string): Promise<AccountLink> {
  if (!UUID_SCHEMA.safeParse(requestId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("account_requests_waiting", { p_organization_id: context.organizationId });
  if (error) return failure(error);
  const row = ((data ?? []) as unknown as AccountRequest[]).find((entry) => entry.id === requestId);
  const phone = loginPhone(row?.phone);
  if (!row?.person || !phone) return fail("notAllowed");
  let link: string;
  if (row.person.profile_id) {
    const made = await makePasswordLink(row.person.profile_id, locale);
    if (!made.ok) return made;
    link = made.link;
  } else {
    const form = new FormData();
    form.set("email", phone);
    const made = await inviteToPortal(row.person.id, locale, form);
    if (!made.ok) return made;
    link = made.link;
  }
  const marked = await context.supabase.rpc("mark_account_request", { p_id: requestId, p_close: false });
  if (marked.error) return failure(marked.error);
  refresh();
  return { ok: true, link, phone };
}

export async function closeAccountRequest(requestId: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(requestId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("mark_account_request", { p_id: requestId, p_close: true });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: requestId };
}

interface AccountRequest {
  id: string;
  phone: string;
  person: { id: string; profile_id: string | null } | null;
}
