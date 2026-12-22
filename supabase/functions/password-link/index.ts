// New password from a link made by the church office (Administration → Comptes).
// The link's secret is the only proof needed, so the caller has no login yet:
// the database checks it (known, unused, not expired), then the password is set
// through the authentication service's own admin interface.
import { createClient } from "jsr:@supabase/supabase-js@2";

const answer = (body: Record<string, unknown>) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "no-store" } });

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  let token: unknown, password: unknown;
  try {
    ({ token, password } = await request.json());
  } catch {
    return answer({ error: "invalid" });
  }
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return answer({ error: "linkExpired" });
  if (typeof password !== "string" || password.length < 10 || new TextEncoder().encode(password).length > 72) return answer({ error: "invalid" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: account, error } = await admin.rpc("password_link_account", { p_token: token, p_use: false });
  if (error) {
    console.error("password_link_account", error.code);
    return answer({ error: "failed" });
  }
  if (!account) return answer({ error: "linkExpired" });
  const changed = await admin.auth.admin.updateUserById(account.profile_id, { password });
  if (changed.error) {
    console.error("updateUserById", changed.error.code);
    return answer({ error: changed.error.code === "weak_password" ? "passwordWeak" : changed.error.code === "same_password" ? "samePassword" : "failed" });
  }
  // Used only once the password is really changed: a refused password leaves the link valid.
  const used = await admin.rpc("password_link_account", { p_token: token, p_use: true });
  if (used.error) console.error("password_link_account use", used.error.code);
  return answer({ email: account.email });
});
