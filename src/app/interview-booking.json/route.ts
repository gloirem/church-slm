import { headers } from "next/headers";
import type { Json } from "@/services/supabase/types";
import { churchForHost } from "@/lib/tenant/host";
import { createSupabasePublicClient } from "@/services/supabase/public";

/**
 * The appointment form of the church's own website. GET: the times already
 * taken (day, time, pastor; never a name). POST: books one. The database
 * checks everything and limits how many can be sent.
 */
export async function GET() {
  const church = churchForHost((await headers()).get("host"));
  const supabase = createSupabasePublicClient();
  if (!church || !supabase) return Response.json({ error: "not_found" }, { status: 404, headers: CORS });
  const { data, error } = await supabase.rpc("interview_times_taken", { p_organization_slug: church.slug });
  if (error) return Response.json({ error: "unavailable" }, { status: 503, headers: CORS });
  return Response.json({ taken: data ?? [] }, { headers: { ...CORS, "cache-control": "no-store" } });
}

const FIELDS = ["name", "phone", "email", "on", "time", "with", "topic", "occupation", "district", "church", "join"];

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
  const values = Object.fromEntries(FIELDS.map((key) => [key, String((body as Record<string, unknown>)[key] ?? "").slice(0, 1200)]));
  const { error } = await supabase.rpc("book_interview_public", { p_organization_slug: church.slug, p: values as Json });
  if (!error) return Response.json({ ok: true }, { status: 201, headers: CORS });
  if (error.code === "23505") return Response.json({ error: "time_taken" }, { status: 409, headers: CORS });
  if (error.code === "54000") return Response.json({ error: "too_many" }, { status: 429, headers: CORS });
  if (error.code === "22023") return Response.json({ error: "invalid", detail: error.message }, { status: 400, headers: CORS });
  console.error("[interview booking]", error.code);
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
