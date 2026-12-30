// Rings the phones for the people to call back. Called by the database, every
// minute when something is due, with a password only the two of them know.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorization, newKeys, seal } from "./webpush.ts";

interface Item { device: string; endpoint: string; p256dh: string; auth: string; reminder: string | null; message: Record<string, string> }
const SUBJECT = "mailto:support@saltnlightm.com";

Deno.serve(async (request: Request) => {
  const token = request.headers.get("x-hook-token") ?? "";
  if (request.method !== "POST" || !/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 404 });
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: work, error } = await admin.rpc("push_work", { p_token: token });
  if (error) {
    console.error("push_work", error.code);
    return new Response(null, { status: 404 });
  }
  if (!work.public_key) {
    const made = await admin.rpc("push_report", { p_token: token, p: await newKeys() });
    if (made.error) console.error("push_report keys", made.error.code);
    return Response.json({ keys: !made.error });
  }
  const gone: string[] = [];
  const failed: string[] = [];
  const reached = new Set<string>();
  const statuses: number[] = [];
  await Promise.all((work.items as Item[]).map(async (item) => {
    try {
      const answer = await fetch(item.endpoint, {
        method: "POST",
        headers: { Authorization: await authorization(item.endpoint, work.public_key, work.private_key, SUBJECT), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "7200", Urgency: "high" },
        body: await seal(JSON.stringify(item.message), item.p256dh, item.auth),
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      });
      statuses.push(answer.status);
      if (answer.ok) reached.add(item.reminder ?? "");
      else if (answer.status === 404 || answer.status === 410) gone.push(item.device);
      else {
        console.error("push", new URL(item.endpoint).host, answer.status);
        if (item.reminder) failed.push(item.reminder);
      }
    } catch (problem) {
      console.error("push", (problem as Error).name);
      if (item.reminder) failed.push(item.reminder);
    }
  }));
  // One of the person's phones rang: it is not sent again to the others.
  const report = await admin.rpc("push_report", { p_token: token, p: { gone, failed: failed.filter((id) => !reached.has(id)) } });
  if (report.error) console.error("push_report", report.error.code);
  return Response.json({ sent: statuses.filter((status) => status < 300).length, gone: gone.length, failed: failed.length });
});
