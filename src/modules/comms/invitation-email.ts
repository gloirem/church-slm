import "server-only";
import type { createSupabaseServerClient } from "@/services/supabase/server";

type Supabase = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

/**
 * Asks the platform to e-mail a fresh invitation link to the invited address.
 * Only the holder of the token (the person who just created the invitation)
 * can do this. Returns false when e-mail is not set up for the church.
 */
export async function emailInvitation(supabase: Supabase, kind: "staff" | "student" | "instructor", token: string, link: string): Promise<boolean> {
  const { error } = await supabase.rpc("comm_email_invitation", { p_kind: kind, p_token: token, p_link: link });
  if (error) console.error("[comms] comm_email_invitation", error.code);
  return !error;
}
