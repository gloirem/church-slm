import { NextResponse, type NextRequest } from "next/server";
import { isLocale } from "@/i18n/config";
import { isAdminPath, splitLocale } from "@/lib/routing";
import { externalSiteRoute } from "@/lib/tenant/external-site";
import { churchForHost } from "@/lib/tenant/host";
import { isAdminRoute } from "@/modules/admin/sections";
import { isInvitationToken, isMemberPath, MEMBER_HOME, safeNextPath, STUDENT_HOME } from "@/modules/portal/model";
import { contentExists, contentTarget } from "@/modules/website/content-lookup";
import { getSupabaseConfig } from "@/services/supabase/config";
import { hasSessionCookie, refreshSession } from "@/services/supabase/session";

const UNKNOWN_HOST_HTML = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Site introuvable</title><body style="font-family:system-ui,sans-serif;background:#FAF8F5;color:#1C1A17;padding:48px 16px;max-width:36rem;margin:auto"><h1 style="font-size:1.75rem">Site introuvable</h1><p>Aucune église n’est associée à cette adresse.</p><p lang="en">No church is linked to this address.</p></body></html>`;

/**
 * 1. Resolves the church from the host.
 * 2. Ensures a locale prefix (`/fr`, `/en`).
 * 3. Rewrites `/{locale}/…` to the internal `/{church}/{locale}/…` route, so
 *    public pages stay cacheable per church and the URL never shows the slug.
 * 4. Answers 404 for a content slug the church has not published
 *    (`/{slug}`, `/sermons/{slug}`, `/events/{slug}`, `/news/{slug}`).
 * 5. For the staff area, answers 404 for routes outside the church's package,
 *    refreshes the session and redirects anonymous users to sign-in.
 * 6. For the member's own space (`/me`), refreshes the session and redirects
 *    anonymous users to sign-in.
 * 7. Sends somebody who is still signed in from the sign-in page to their space.
 * 8. For a church whose public website is elsewhere, sends its public pages
 *    there and opens the sign-in at the root.
 */
export async function proxy(request: NextRequest) {
  const church = churchForHost(request.headers.get("host"));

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

  // A church whose public website is elsewhere: its public pages go there.
  const external = externalSiteRoute(church.externalSite, rest);
  if (external.kind === "external") return NextResponse.redirect(external.url, 302);
  if (external.kind === "sign-in") {
    const signInPage = request.nextUrl.clone();
    signInPage.pathname = `/${locale}/sign-in`;
    signInPage.search = "";
    return NextResponse.redirect(signInPage);
  }

  const admin = isAdminPath(rest);
  const rewriteTarget = request.nextUrl.clone();
  // Unknown staff routes, and content slugs the church has not published, go to
  // a path no page matches: the status must be a real 404, and a page that has
  // started to stream can no longer set it.
  const target = admin ? null : contentTarget(rest);
  // An invitation address that cannot be a token is a 404 before the page starts.
  const invitation = /^\/invitation\/([^/]*)\/?$/.exec(rest);
  const missing = admin
    ? !isAdminRoute(church, rest.replace(/\/$/, ""))
    : invitation
      ? !isInvitationToken(invitation[1])
      : target !== null && !(await contentExists(church.slug, target));
  rewriteTarget.pathname = missing
    ? `/${church.slug}/${locale}/not-found/${admin ? "app" : "content"}`
    : `/${church.slug}${pathname}`;
  const rewrite = () => NextResponse.rewrite(rewriteTarget, { request: { headers: request.headers } });

  const supabase = getSupabaseConfig();
  const page = rest.replace(/\/$/, "");
  // Somebody still signed in never sees the empty sign-in form: they go on to their own space.
  if (supabase && (page === "/sign-in" || page === "/membre") && request.method === "GET" && hasSessionCookie(request)) {
    const session = await refreshSession(request, supabase, rewrite).catch(() => null);
    if (!session) return rewrite();
    if (!session.signedIn) return session.response;
    const home = request.nextUrl.clone();
    home.pathname = `/${locale}${safeNextPath(request.nextUrl.searchParams.get("next")) ?? (page === "/membre" ? MEMBER_HOME : "/start")}`;
    home.search = "";
    const onward = NextResponse.redirect(home);
    // A session renewed on the way must reach the browser.
    for (const cookie of session.response.cookies.getAll()) onward.cookies.set(cookie);
    onward.headers.set("cache-control", "private, no-store");
    return onward;
  }
  if (!supabase || !(admin || isMemberPath(page))) return rewrite();

  const { response, signedIn } = await refreshSession(request, supabase, rewrite);
  if (signedIn) return response;

  const signIn = request.nextUrl.clone();
  // The student space and the teacher space are linked from the church's website: come back there after sign-in.
  const wanted = rest.startsWith(`${STUDENT_HOME}`) ? STUDENT_HOME : rest.startsWith("/me/teach") ? "/me/teach" : null;
  // Members have their own sign-in page, without the list of posts.
  signIn.pathname = `/${locale}/${!admin && !wanted ? "membre" : "sign-in"}`;
  signIn.search = wanted ? `?next=${wanted}` : "";
  return NextResponse.redirect(signIn);
}

export const config = {
  // Every page request; skips Next.js internals and files with an extension.
  matcher: ["/((?!_next/|api/|.*\\.[\\w]+$).*)"],
};
