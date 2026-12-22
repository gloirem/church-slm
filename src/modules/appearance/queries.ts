import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createSupabasePublicClient } from "@/services/supabase/public";
import { cleanSettings, type Appearance } from "./model";

/** Cache tag of a church's look; expired when the look is saved. */
export const appearanceTag = (churchSlug: string) => `appearance:${churchSlug}`;

/** A church's look, shared by every page for ten minutes or until it is saved again. */
export async function getAppearance(churchSlug: string): Promise<Appearance> {
  "use cache";
  cacheLife({ stale: 600, revalidate: 600, expire: 86400 });
  cacheTag(appearanceTag(churchSlug));
  const client = createSupabasePublicClient();
  if (!client) return { settings: {}, logo: null };
  const { data } = await client.rpc("app_appearance", { p_organization_slug: churchSlug });
  const value = (data ?? {}) as { settings?: unknown; logo?: unknown };
  return {
    settings: cleanSettings(value.settings),
    logo: typeof value.logo === "string" && value.logo.startsWith("data:image/") ? value.logo : null,
  };
}
