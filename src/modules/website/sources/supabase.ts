import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables, WorkflowTable } from "@/services/supabase/types";
import type { SermonQuery } from "../types";
import type { Counted, StaffSource } from "./types";

type Client = SupabaseClient<Database>;

/** Keeps letters, digits, spaces, apostrophes and hyphens: safe inside a PostgREST `or` filter. */
export function searchTerm(text: string): string {
  return text
    .replace(/[^\p{L}\p{N}\s'’-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

type Failure = { message: string } | null;

function many<T>(result: { data: T[] | null; error: Failure }): T[] {
  if (result.error) throw new Error(`Supabase: ${result.error.message}`);
  return result.data ?? [];
}

function one<T>(result: { data: T; error: Failure }): T {
  if (result.error) throw new Error(`Supabase: ${result.error.message}`);
  return result.data;
}

/**
 * Content source backed by Supabase. Row-level security decides what the
 * client may read; scope "public" also filters explicitly so the queries use
 * the partial indexes and never depend on who happens to be signed in.
 *
 * NOT YET RUN from the app against the real project (the app is not connected
 * to it): see DEVELOPMENT_STATUS.md.
 */
export function createSupabaseSource(
  client: Client,
  organization: { id: string; slug: string },
  scope: "public" | "staff",
): StaffSource {
  const organizationId = organization.id;
  const isPublic = scope === "public";
  const now = () => new Date().toISOString();

  return {
    profile: async () =>
      one(
        await client.from("organization_public_profiles").select("*").eq("organization_id", organizationId).maybeSingle(),
      ),
    media: async (ids) =>
      ids.length === 0
        ? []
        : many(await client.from("media_assets").select("*").eq("organization_id", organizationId).in("id", ids)),
    serviceSchedules: async () => {
      let query = client.from("service_schedules").select("*").eq("organization_id", organizationId);
      if (isPublic) query = query.eq("is_active", true);
      return many(await query.order("weekday").order("start_time").order("position"));
    },
    sections: async () => {
      let query = client.from("website_sections").select("*").eq("organization_id", organizationId);
      if (isPublic) query = query.eq("is_visible", true);
      return many(await query.order("position").order("code"));
    },
    // Visitors cannot read `branches`: the function returns the public columns
    // of active branches only (headquarters first).
    branches: async () => many(await client.rpc("public_branches", { org_slug: organization.slug })),
    navigation: async () => {
      let query = client.from("website_navigation").select("*").eq("organization_id", organizationId);
      if (isPublic) query = query.eq("is_visible", true);
      return many(await query.order("location").order("position"));
    },
    announcements: async () => {
      let query = client.from("announcements").select("*").eq("organization_id", organizationId);
      if (isPublic) {
        // The database's public rule is status only: the page applies the window.
        query = query
          .eq("status", "published")
          .or(`starts_at.is.null,starts_at.lte.${now()}`)
          .or(`ends_at.is.null,ends_at.gt.${now()}`);
      } else {
        query = query.neq("status", "archived");
      }
      return many(await query.order("starts_at", { ascending: false, nullsFirst: false }).limit(20));
    },
    series: async () => {
      let query = client.from("sermon_series").select("*").eq("organization_id", organizationId);
      query = isPublic ? query.eq("status", "published") : query.neq("status", "archived");
      return many(await query.order("published_at", { ascending: false, nullsFirst: false }));
    },
    sermons: async (filters: SermonQuery, pageSize): Promise<Counted<Tables<"sermons">>> => {
      let query = client.from("sermons").select("*", { count: "exact" }).eq("organization_id", organizationId);
      query = isPublic ? query.eq("status", "published") : query.neq("status", "archived");
      if (filters.language) query = query.eq("language", filters.language);
      if (filters.speaker) query = query.eq("speaker_name", filters.speaker);
      if (filters.series) {
        const series = one(
          await client
            .from("sermon_series")
            .select("id")
            .eq("organization_id", organizationId)
            .eq("slug", filters.series)
            .maybeSingle(),
        );
        if (!series) return { rows: [], total: 0 };
        query = query.eq("series_id", series.id);
      }
      const term = searchTerm(filters.q);
      if (term) query = query.or(`title->>fr.ilike.*${term}*,title->>en.ilike.*${term}*,speaker_name.ilike.*${term}*`);
      const from = (Math.max(filters.page, 1) - 1) * pageSize;
      const result = await query
        .order("preached_on", { ascending: false, nullsFirst: false })
        .order("id")
        .range(from, from + pageSize - 1);
      return { rows: many(result), total: result.count ?? 0 };
    },
    sermonBySlug: async (slug) => {
      let query = client.from("sermons").select("*").eq("organization_id", organizationId).eq("slug", slug);
      if (isPublic) query = query.eq("status", "published");
      return one(await query.maybeSingle());
    },
    speakers: async () => {
      const rows = many(
        await client
          .from("sermons")
          .select("speaker_name")
          .eq("organization_id", organizationId)
          .eq("status", "published")
          .not("speaker_name", "is", null)
          .limit(1000),
      );
      return [...new Set(rows.flatMap((row) => row.speaker_name ?? []))].sort((a, b) => a.localeCompare(b));
    },
    events: async () => {
      let query = client.from("events").select("*").eq("organization_id", organizationId);
      query = isPublic ? query.eq("status", "published").eq("is_public", true) : query.neq("status", "archived");
      return many(await query.order("starts_at").limit(200));
    },
    eventBySlug: async (slug) => {
      let query = client.from("events").select("*").eq("organization_id", organizationId).eq("slug", slug);
      if (isPublic) query = query.eq("status", "published").eq("is_public", true);
      return one(await query.maybeSingle());
    },
    pages: async (type, page, pageSize): Promise<Counted<Tables<"website_pages">>> => {
      let query = client
        .from("website_pages")
        .select("*", { count: "exact" })
        .eq("organization_id", organizationId)
        .eq("page_type", type);
      query = isPublic
        ? query.eq("status", "published").or(`publish_at.is.null,publish_at.lte.${now()}`)
        : query.neq("status", "archived");
      const from = (Math.max(page, 1) - 1) * pageSize;
      const result = await query
        .order("published_at", { ascending: false, nullsFirst: false })
        .range(from, from + pageSize - 1);
      return { rows: many(result), total: result.count ?? 0 };
    },
    pageBySlug: async (slug) => {
      let query = client.from("website_pages").select("*").eq("organization_id", organizationId).eq("slug", slug);
      if (isPublic) query = query.eq("status", "published").or(`publish_at.is.null,publish_at.lte.${now()}`);
      return one(await query.maybeSingle());
    },

    list: async <T extends WorkflowTable>(table: T) =>
      many(
        await client
          .from(table as WorkflowTable)
          .select("*")
          .eq("organization_id", organizationId)
          .order("updated_at", { ascending: false })
          .limit(200),
      ) as Tables<T>[],
    byId: async <T extends WorkflowTable>(table: T, id: string) =>
      one(
        await client.from(table as WorkflowTable).select("*").eq("organization_id", organizationId).eq("id", id).maybeSingle(),
      ) as Tables<T> | null,
    revisions: async (table, id) =>
      many(
        await client
          .from("content_revisions")
          .select("*")
          .eq("organization_id", organizationId)
          .eq("entity_table", table)
          .eq("entity_id", id)
          .order("created_at", { ascending: false })
          .limit(50),
      ),
    inquiries: async () =>
      many(
        await client
          .from("contact_inquiries")
          .select("*")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .limit(100),
      ),
    allMedia: async () =>
      many(
        await client
          .from("media_assets")
          .select("*")
          .eq("organization_id", organizationId)
          .is("archived_at", null)
          .order("created_at", { ascending: false })
          .limit(200),
      ),
  };
}
