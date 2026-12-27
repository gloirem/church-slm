import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import type { SupabaseConfig } from "./config";

/** Whether the browser carries a Supabase session, checked before asking for anything. */
export function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name }) => /^sb-.+-auth-token(\.\d+)?$/.test(name));
}

/**
 * Refreshes the Supabase session inside the proxy and copies refreshed
 * cookies onto the response. Returns whether a verified user is signed in.
 */
export async function refreshSession(
  request: NextRequest,
  config: SupabaseConfig,
  buildResponse: () => NextResponse,
): Promise<{ response: NextResponse; signedIn: boolean }> {
  let response = buildResponse();

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = buildResponse();
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  return { response, signedIn: Boolean(data?.claims) };
}
