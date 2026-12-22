import { headers } from "next/headers";
import { renderRobots } from "@/lib/seo";
import { churchForHost } from "@/lib/tenant/host";
import { isModuleEnabled } from "@/lib/tenant/modules";
import { requestOrigin } from "@/modules/website/site-files";

export async function GET() {
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  const body = church
    ? renderRobots(requestOrigin(church, host), isModuleEnabled(church, "website") && !church.externalSite)
    : "User-agent: *\nDisallow: /\n";
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
