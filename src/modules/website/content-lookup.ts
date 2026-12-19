import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/services/supabase/config";
import type { Database } from "@/services/supabase/types";
import { COMING_SOON, LEGAL_NAV, RESERVED_SLUGS } from "./navigation";
import { fileDataset } from "./sources/files";
import { createMemorySource } from "./sources/memory";
import { createSupabaseSource } from "./sources/supabase";
import type { ContentSource } from "./sources/types";

/**
 * Existence check for content addressed by a slug, made by the proxy BEFORE
 * the page starts rendering.
 *
 * Why here: with Cache Components the prerendered shell is sent first, with
 * status 200, so a `notFound()` inside the page comes too late to change the
 * status (node_modules/next/dist/docs/app/api-reference/file-conventions/
 * loading.md, "Status codes"). The documented way to answer a real 404 is to
 * check the slug in the proxy and rewrite to a not-found route.
 */
export type ContentKind = "page" | "article" | "sermon" | "event";
export interface ContentTarget {
  kind: ContentKind;
  slug: string;
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const COLLECTION_ROUTES: Record<string, ContentKind> = { sermons: "sermon", events: "event", news: "article" };
/** Top-level paths that are routes of the application or built-in pages: never looked up. */
const BUILT_IN: readonly string[] = [...RESERVED_SLUGS, ...Object.keys(COMING_SOON), ...LEGAL_NAV];

/**
 * The content a public path points at, when its existence depends on what the
 * church published: `/{slug}`, `/sermons/{slug}`, `/events/{slug}`, `/news/{slug}`.
 * `null` for every other path (built-in routes, lists, deeper paths).
 */
export function contentTarget(path: string): ContentTarget | null {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 1) return BUILT_IN.includes(parts[0]) ? null : { kind: "page", slug: parts[0] };
  if (parts.length === 2 && parts[0] in COLLECTION_ROUTES) return { kind: COLLECTION_ROUTES[parts[0]], slug: parts[1] };
  return null;
}

async function lookup(source: ContentSource, { kind, slug }: ContentTarget): Promise<boolean> {
  if (kind === "sermon") return (await source.sermonBySlug(slug)) !== null;
  if (kind === "event") return (await source.eventBySlug(slug)) !== null;
  return (await source.pageBySlug(slug))?.page_type === kind;
}

/** Same lifetime as the content cache: a page unpublished meanwhile is caught by the page itself. */
const FOUND_TTL = 5 * 60_000;
const ORGANIZATION_TTL = 5 * 60_000;
const found = new Map<string, number>();
const organizations = new Map<string, { id: string; slug: string; until: number }>();

async function databaseSource(churchSlug: string, now: number): Promise<ContentSource | null> {
  const config = getSupabaseConfig();
  if (!config) return null;
  const client = createClient<Database>(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  let organization = organizations.get(churchSlug);
  if (!organization || organization.until <= now) {
    const { data, error } = await client.rpc("resolve_organization", { p_slug: churchSlug });
    if (error) throw new Error(error.message);
    if (!data?.[0]) return createMemorySource(fileDataset(""), "public", () => new Date(now));
    organization = { id: data[0].id, slug: data[0].slug, until: now + ORGANIZATION_TTL };
    organizations.set(churchSlug, organization);
  }
  return createSupabaseSource(client, organization, "public");
}

/**
 * Whether the church has published this content. Only "yes" answers are
 * remembered (five minutes), so something just published is found at once.
 * If the database cannot be reached the answer is "yes": the page then decides,
 * as before, rather than a working page being turned into a 404.
 *
 * The database branch has NOT been run against a real project (the app is not
 * connected to one): see DEVELOPMENT_STATUS.md.
 */
export async function contentExists(churchSlug: string, target: ContentTarget, now = Date.now()): Promise<boolean> {
  if (!SLUG.test(target.slug) || target.slug.length > 120) return false;
  const key = `${churchSlug}:${target.kind}:${target.slug}`;
  if ((found.get(key) ?? 0) > now) return true;
  try {
    const source =
      (await databaseSource(churchSlug, now)) ?? createMemorySource(fileDataset(churchSlug), "public", () => new Date(now));
    const exists = await lookup(source, target);
    if (exists) {
      if (found.size > 5000) found.clear();
      found.set(key, now + FOUND_TTL);
    }
    return exists;
  } catch (error) {
    console.error("[content-lookup]", error instanceof Error ? error.message : error);
    return true;
  }
}
