import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";
import type { Database } from "./types";

/**
 * Anonymous client without cookies or session: a visitor's view of the
 * database, limited by row-level security to published content. Safe to use
 * inside cached functions because it reads nothing from the request.
 */
export function createSupabasePublicClient() {
  const config = getSupabaseConfig();
  if (!config) return null;
  return createClient<Database>(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
