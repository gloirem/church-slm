import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { createSupabasePublicClient } from "./public";
import { createSupabaseServerClient } from "./server";
import type { Database } from "./types";

type Organizations = Database["public"]["Functions"]["resolve_organization"]["Returns"];
type Grants = Database["public"]["Functions"]["my_permissions"]["Returns"];

/** Cache tag of a church's identity (slug → id); expire it when a church is renamed or suspended. */
export const organizationTag = (churchSlug: string) => `org:${churchSlug}`;

/**
 * The church behind a slug, shared by every request for five minutes instead
 * of one database round trip per page. Only public facts (id, slug, name,
 * locale) are cached; every read and write is still checked by the database,
 * including whether the church is active.
 */
async function cachedOrganization(churchSlug: string): Promise<Organizations | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  cacheTag(organizationTag(churchSlug));
  const client = createSupabasePublicClient();
  if (!client) return null;
  const { data, error } = await client.rpc("resolve_organization", { p_slug: churchSlug });
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data ?? [];
}

/** Same shape as `supabase.rpc("resolve_organization", …)`, so call sites keep their code. */
export async function lookupOrganization(churchSlug: string): Promise<{ data: Organizations | null; error: { message: string } | null }> {
  try {
    return { data: await cachedOrganization(churchSlug), error: null };
  } catch (error) {
    return { data: null, error: { message: error instanceof Error ? error.message : String(error) } };
  }
}

/**
 * The signed-in user's permissions in a church, asked once per request however
 * many parts of the page need them. Never shared between requests, so a removed
 * role takes effect on the next click.
 */
export const myPermissions = cache(async (organizationId: string): Promise<{ data: Grants | null; error: { message: string } | null }> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { data: null, error: { message: "not configured" } };
  const { data, error } = await supabase.rpc("my_permissions", { org_id: organizationId });
  return { data, error: error ? { message: error.message } : null };
});
