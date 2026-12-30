import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { landingPath, MEMBER_HOME } from "@/modules/portal/model";
import { lookupOrganization } from "@/services/supabase/lookups";
import { createSupabaseServerClient } from "@/services/supabase/server";

/**
 * Where the installed app opens: a signed-in person goes straight to their
 * space (the workspace for staff, Mon espace for members), anyone else to the
 * sign-in.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ church: string; locale: string }> }) {
  const { church, locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  // Installed from the members' page: always the members' side.
  const member = request.nextUrl.searchParams.get("espace") === "membre";
  const supabase = await createSupabaseServerClient();
  const claims = supabase ? (await supabase.auth.getClaims()).data : null;
  if (!supabase || !claims?.claims.sub) redirect(localizePath(locale, member ? "/membre" : "/sign-in"));
  if (member) redirect(localizePath(locale, MEMBER_HOME));
  const { data: organizations } = await lookupOrganization(church);
  const organizationId = organizations?.[0]?.id;
  const permissions = organizationId ? (await supabase.rpc("my_permissions", { org_id: organizationId })).data : null;
  redirect(localizePath(locale, landingPath(permissions?.length ?? 0)));
}
