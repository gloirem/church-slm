import "server-only";
import { getRequestChurch } from "@/lib/tenant/request";
import type { ActionResult } from "@/modules/cms/actions";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { lookupOrganization } from "@/services/supabase/lookups";

/** Shared by the server actions of the people modules (members, visitors). */

export type Failure = Extract<ActionResult, { ok: false }>;
export const fail = (error: Failure["error"], fields?: Record<string, string>): Failure => ({ ok: false, error, fields });

/** Maps a PostgreSQL / PostgREST error to a message key. Details stay on the server. */
export function failure(error: { code?: string; message?: string }): Failure {
  console.error("[people]", error.code, error.message);
  if (error.code === "23505") return fail("duplicate");
  if (error.code === "42501" || error.code === "PGRST301") return fail("notAllowed");
  if (error.code === "23P01") return fail("conflict");
  if (error.code === "23514" || error.code === "22023" || error.code === "23503") return fail("refused");
  return fail("failed");
}

export const readForm = (formData: FormData) =>
  Object.fromEntries([...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"));

/** The signed-in user's own client and the church of the request host. */
export async function staffContext() {
  const [church, supabase] = await Promise.all([getRequestChurch(), createSupabaseServerClient()]);
  if (!church || !supabase) return { ok: false, result: fail("notConnected") } as const;

  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    lookupOrganization(church.slug),
  ]);
  const organizationId = organizations?.[0]?.id;
  if (!claims?.claims.sub) return { ok: false, result: fail("signedOut") } as const;
  if (!organizationId) return { ok: false, result: fail("notAllowed") } as const;
  return { ok: true, supabase, organizationId, userId: claims.claims.sub } as const;
}
