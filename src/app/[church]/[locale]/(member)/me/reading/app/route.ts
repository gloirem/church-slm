import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { getRequestChurch } from "@/lib/tenant/request";
import { lookupOrganization } from "@/services/supabase/lookups";
import { createSupabaseServerClient } from "@/services/supabase/server";

/**
 * Opens the church's Bible reader as the signed-in person. The one-time pass
 * travels after the "#", so it reaches no server log; without a member record
 * the reader opens as for anybody.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const [church, supabase] = await Promise.all([getRequestChurch(), createSupabaseServerClient()]);
  if (!church?.bibleApp) redirect(localizePath(locale, "/me/reading"));
  const claims = supabase ? (await supabase.auth.getClaims()).data : null;
  if (!supabase || !claims?.claims.sub) redirect(localizePath(locale, "/sign-in"));
  // Only from our own page: another site cannot open passes in the person's name.
  if ((request.headers.get("sec-fetch-site") ?? "same-origin") === "cross-site") redirect(localizePath(locale, "/me/reading"));
  const { data: organizations } = await lookupOrganization(church.slug);
  const organizationId = organizations?.[0]?.id;
  const { data: token } = organizationId ? await supabase.rpc("bible_app_link", { p_organization_id: organizationId }) : { data: null };
  redirect(token ? `${church.bibleApp}#lien=${token}` : church.bibleApp);
}
