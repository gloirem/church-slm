import type { Church } from "./types";

export interface TenantEnv {
  /** Platform domain under which each church gets `{slug}.{rootDomain}`. */
  rootDomain?: string;
  /** Church served when the host matches nothing (single-church deployments). */
  fallbackSlug?: string;
  /** Church served on local development hosts. */
  localSlug: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
}

/** Label of `host` under `parent` ("" when nested deeper), or `null` when not under it. */
function subdomainOf(host: string, parent: string): string | null {
  const suffix = `.${parent}`;
  if (!host.endsWith(suffix)) return null;
  const label = host.slice(0, -suffix.length);
  return label.includes(".") ? "" : label;
}

/**
 * Maps a request host to a church slug, or `null` for an unknown host.
 * Order: custom domain → `{slug}.{rootDomain}` → `{slug}.localhost` →
 * local host → configured fallback.
 */
export function resolveChurchSlug(
  rawHost: string | null | undefined,
  churches: readonly Pick<Church, "slug" | "domains">[],
  env: TenantEnv,
): string | null {
  const has = (slug: string | null | undefined): slug is string =>
    !!slug && churches.some((church) => church.slug === slug);
  const fallback = has(env.fallbackSlug) ? env.fallbackSlug : null;

  if (!rawHost) return fallback;
  const host = normalizeHost(rawHost);
  const bare = host.replace(/^www\./, "");

  const byDomain = churches.find((church) =>
    church.domains.some((domain) => normalizeHost(domain).replace(/^www\./, "") === bare),
  );
  if (byDomain) return byDomain.slug;

  const rootDomain = env.rootDomain ? normalizeHost(env.rootDomain) : null;
  const label = (rootDomain ? subdomainOf(host, rootDomain) : null) ?? subdomainOf(host, "localhost");
  // A subdomain of the platform never falls back to another church.
  if (label !== null) return has(label) ? label : null;

  if (LOCAL_HOSTS.has(host)) return has(env.localSlug) ? env.localSlug : fallback;

  return fallback;
}
