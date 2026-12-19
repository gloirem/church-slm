import { NextResponse, type NextRequest } from "next/server";
import { isLocale } from "@/i18n/config";
import { isAdminPath, splitLocale } from "@/lib/routing";
import { getChurches, PILOT_CHURCH_SLUG } from "@/lib/tenant/churches";
import { resolveChurchSlug } from "@/lib/tenant/resolve";
import { isAdminRoute } from "@/modules/admin/sections";
import { getSupabaseConfig } from "@/services/supabase/config";
import { refreshSession } from "@/services/supabase/session";

const UNKNOWN_HOST_HTML = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Site introuvable</title><body style="font-family:system-ui,sans-serif;background:#FAF8F5;color:#1C1A17;padding:48px 16px;max-width:36rem;margin:auto"><h1 style="font-size:1.75rem">Site introuvable</h1><p>Aucune église n’est associée à cette adresse.</p><p lang="en">No church is linked to this address.</p></body></html>`;

/**
 * 1. Resolves the church from the host.
 * 2. Ensures a locale prefix (`/fr`, `/en`).
 * 3. Rewrites `/{locale}/…` to the internal `/{church}/{locale}/…` route, so
 *    public pages stay cacheable per church and the URL never shows the slug.
 * 4. For the staff area, answers 404 for routes outside the church's package,
 *    refreshes the session and redirects anonymous users to sign-in.
 */
export async function proxy(request: NextRequest) {
  const churches = getChurches();
  const slug = resolveChurchSlug(request.headers.get("host"), churches, {
    rootDomain: process.env.PLATFORM_ROOT_DOMAIN,
    fallbackSlug: process.env.DEFAULT_CHURCH_SLUG,
    localSlug: process.env.DEFAULT_CHURCH_SLUG ?? PILOT_CHURCH_SLUG,
  });
  const church = churches.find((candidate) => candidate.slug === slug);

  if (!church) {
    return new NextResponse(UNKNOWN_HOST_HTML, {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  const { pathname } = request.nextUrl;
  const { locale, rest } = splitLocale(pathname);

  if (!locale) {
    const remembered = request.cookies.get("NEXT_LOCALE")?.value;
    const target = request.nextUrl.clone();
    target.pathname = `/${isLocale(remembered) ? remembered : church.defaultLocale}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(target);
  }

  const admin = isAdminPath(rest);
  const rewriteTarget = request.nextUrl.clone();
  // Unknown staff routes go to a path no page matches, for a real 404 status.
  rewriteTarget.pathname =
    admin && !isAdminRoute(church, rest.replace(/\/$/, ""))
      ? `/${church.slug}/${locale}/not-found/app`
      : `/${church.slug}${pathname}`;
  const rewrite = () => NextResponse.rewrite(rewriteTarget, { request: { headers: request.headers } });

  const supabase = getSupabaseConfig();
  if (!supabase || !admin) return rewrite();

  const { response, signedIn } = await refreshSession(request, supabase, rewrite);
  if (signedIn) return response;

  const signIn = request.nextUrl.clone();
  signIn.pathname = `/${locale}/sign-in`;
  signIn.search = "";
  return NextResponse.redirect(signIn);
}

export const config = {
  // Every page request; skips Next.js internals and files with an extension.
  matcher: ["/((?!_next/|api/|.*\\.[\\w]+$).*)"],
};
