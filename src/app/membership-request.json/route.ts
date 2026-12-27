import { headers } from "next/headers";
import type { Json } from "@/services/supabase/types";
import { churchForHost } from "@/lib/tenant/host";
import { createSupabasePublicClient } from "@/services/supabase/public";

/**
 * "Devenir membre" on the church's own website. GET: the local churches to
 * choose from. POST: one request, which waits for the office; it creates no
 * person. The database checks everything and limits how many can be sent.
 */
export async function GET() {
  const church = churchForHost((await headers()).get("host"));
  const supabase = createSupabasePublicClient();
  if (!church || !supabase) return Response.json({ error: "not_found" }, { status: 404, headers: CORS });
  const { data, error } = await supabase.rpc("public_branches", { org_slug: church.slug });
  if (error) return Response.json({ error: "unavailable" }, { status: 503, headers: CORS });
  return Response.json({ churches: (data ?? []).map((branch) => ({ id: branch.id, name: branch.name })) }, { headers: { ...CORS, "cache-control": "no-store" } });
}

const FIELDS = ["first_name", "last_name", "phone", "email", "branch", "message"];

export async function POST(request: Request) {
  const church = churchForHost((await headers()).get("host"));
  const supabase = createSupabasePublicClient();
  if (!church || !supabase) return Response.json({ error: "not_found" }, { status: 404, headers: CORS });
  const text = await request.text();
  let body: unknown;
  try {
    body = text.length <= 8000 ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "invalid" }, { status: 400, headers: CORS });
  const values = Object.fromEntries(FIELDS.map((key) => [key, String((body as Record<string, unknown>)[key] ?? "").slice(0, 1000)]));
  const { error } = await supabase.rpc("submit_membership_request", { p_organization_slug: church.slug, p: values as Json });
  if (!error) return Response.json({ ok: true }, { status: 201, headers: CORS });
  if (error.code === "54000") return Response.json({ error: "too_many" }, { status: 429, headers: CORS });
  if (error.code === "22023") return Response.json({ error: "invalid", detail: error.message }, { status: 400, headers: CORS });
  console.error("[membership request]", error.code);
  return Response.json({ error: "unavailable" }, { status: 503, headers: CORS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};
