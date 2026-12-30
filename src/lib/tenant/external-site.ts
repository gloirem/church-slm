/**
 * When a church has its own website elsewhere, the public pages of this
 * platform send visitors there. What stays here: sign-in and account pages,
 * the member space (/me), the workspace (/app), and the working public pages
 * people reach from a message or a QR code (tickets, unsubscribe, forms, certificate check).
 */
const STAYS = ["/start", "/sign-in", "/membre", "/compte", "/forgot-password", "/reset-password", "/auth", "/invitation", "/me", "/app", "/tickets", "/unsubscribe", "/respond", "/adhesion", "/academy/verify", "/not-found"];

export type ExternalSiteRoute = { kind: "stay" } | { kind: "sign-in" } | { kind: "external"; url: string };

/** `rest` is the path after the locale, e.g. "/", "/about", "/sign-in". */
export function externalSiteRoute(externalSite: string | undefined, rest: string): ExternalSiteRoute {
  if (!externalSite) return { kind: "stay" };
  const path = rest.replace(/\/+$/, "") || "/";
  if (path === "/") return { kind: "sign-in" };
  if (STAYS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return { kind: "stay" };
  return { kind: "external", url: externalSite };
}
