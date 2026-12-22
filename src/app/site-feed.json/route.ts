import { headers } from "next/headers";
import { churchForHost } from "@/lib/tenant/host";
import { createSupabasePublicClient } from "@/services/supabase/public";

/**
 * What the church's own website shows from the app: upcoming public events with
 * their poster and details, and the current announcements (see the database
 * function site_feed). Public data only; any website may read it.
 */
export async function GET() {
  const church = churchForHost((await headers()).get("host"));
  const supabase = createSupabasePublicClient();
  if (!church || !supabase) return Response.json({ error: "not_found" }, { status: 404, headers: CORS });
  const { data, error } = await supabase.rpc("site_feed", { p_organization_slug: church.slug });
  if (error || !data) return Response.json({ error: "unavailable" }, { status: 503, headers: CORS });
  return Response.json(data, {
    headers: { ...CORS, "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" },
  });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
};
