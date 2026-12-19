"use server";

import { redirect } from "next/navigation";
import { isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { signInSchema } from "./sign-in-schema";

export type SignInError = "notConfigured" | "invalidCredentials" | "network";

function localized(locale: unknown, path: string): string {
  return localizePath(isLocale(locale) ? locale : "fr", path);
}

/**
 * Signs in with email and password. Returns an error key, or redirects to the
 * workspace on success. Never reports success without Supabase's confirmation.
 */
export async function signIn(locale: string, values: unknown): Promise<{ error: SignInError } | undefined> {
  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) return { error: "invalidCredentials" };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: "notConfigured" };

  try {
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error) return { error: error.status === 400 ? "invalidCredentials" : "network" };
  } catch {
    return { error: "network" };
  }
  redirect(localized(locale, "/app"));
}

export async function signOut(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  redirect(localized(formData.get("locale"), "/sign-in"));
}
