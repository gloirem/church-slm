"use server";
import { createSupabasePublicClient } from "@/services/supabase/public";

/** Opt-out from an e-mail link, as an anonymous visitor: the code in the link is the proof. */
export async function unsubscribe(token: string, all: boolean): Promise<{ status: "done"; church: string; all: boolean } | { status: "not_found" | "failed" }> {
  if (!/^[0-9a-f]{32}$/.test(token)) return { status: "not_found" };
  const supabase = createSupabasePublicClient();
  if (!supabase) return { status: "failed" };
  try {
    const { data, error } = await supabase.rpc("comm_unsubscribe", { p_token: token, p_all: all });
    if (error) return { status: "failed" };
    const result = data as { status?: string; church?: string } | null;
    if (result?.status !== "done") return { status: "not_found" };
    return { status: "done", church: result.church ?? "", all };
  } catch {
    return { status: "failed" };
  }
}
