import { getChurches, PILOT_CHURCH_SLUG } from "./churches";
import { resolveChurchSlug } from "./resolve";
import type { Church } from "./types";

/** Church for a request host: the one rule shared by the proxy, server actions and route handlers. */
export function churchForHost(host: string | null): Church | null {
  const churches = getChurches();
  const slug = resolveChurchSlug(host, churches, {
    rootDomain: process.env.PLATFORM_ROOT_DOMAIN,
    fallbackSlug: process.env.DEFAULT_CHURCH_SLUG,
    localSlug: process.env.DEFAULT_CHURCH_SLUG ?? PILOT_CHURCH_SLUG,
  });
  return churches.find((church) => church.slug === slug) ?? null;
}
