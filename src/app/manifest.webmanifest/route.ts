import { headers } from "next/headers";
import { churchForHost } from "@/lib/tenant/host";

/**
 * Makes the site installable on phones ("Installer l'application" / "Sur
 * l'écran d'accueil"): one manifest per church, chosen by the host. The app
 * opens on /start, which sends a signed-in person to their space and anyone
 * else to the sign-in. `?espace=membre`: the app installed from the members' page.
 */
export async function GET(request: Request) {
  const church = churchForHost((await headers()).get("host"));
  if (!church) return new Response("Not found\n", { status: 404 });
  const locale = church.defaultLocale;
  const member = new URL(request.url).searchParams.get("espace") === "membre";
  const icons = church.app
    ? [
        { src: `${church.app.icons}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: `${church.app.icons}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
        { src: `${church.app.icons}/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
      ]
    : [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }];
  const manifest = {
    // Two apps on one address: the workspace, and the members' side. Each has its own icon on the phone.
    id: member ? "/membre" : "/",
    name: church.name,
    short_name: church.shortName,
    description: locale === "fr" ? `L'application de ${church.name}` : `${church.name} app`,
    lang: locale,
    start_url: `/${locale}/start?source=app${member ? "&espace=membre" : ""}`,
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: church.app?.themeColor ?? "#FFFFFF",
    theme_color: church.app?.themeColor ?? "#24476B",
    icons,
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
