import type { Database, Tables, WorkflowTable } from "@/services/supabase/types";
import type { SermonQuery } from "../types";

export type Row<T extends keyof Rows> = Rows[T];
interface Rows {
  profile: Tables<"organization_public_profiles">;
  media: Tables<"media_assets">;
  schedule: Tables<"service_schedules">;
  nav: Tables<"website_navigation">;
  announcement: Tables<"announcements">;
  series: Tables<"sermon_series">;
  sermon: Tables<"sermons">;
  event: Tables<"events">;
  page: Tables<"website_pages">;
  inquiry: Tables<"contact_inquiries">;
  revision: Tables<"content_revisions">;
  section: Tables<"website_sections">;
  /** One row of `public_branches`: the only branch columns a visitor may read. */
  branch: Database["public"]["Functions"]["public_branches"]["Returns"][number];
}

export type WorkflowRow = Tables<WorkflowTable>;

export interface Counted<T> {
  rows: T[];
  total: number;
}

/**
 * Reads website content as database rows. One implementation queries Supabase,
 * the other serves an in-memory dataset (the pilot's content file, or the demo
 * fixtures), so pages and mappers never know which one is behind them.
 *
 * Scope "public" returns only what a visitor may see; scope "staff" returns
 * every status the signed-in user is allowed to read.
 */
export interface ContentSource {
  profile(): Promise<Row<"profile"> | null>;
  media(ids: string[]): Promise<Row<"media">[]>;
  serviceSchedules(): Promise<Row<"schedule">[]>;
  /** Homepage sections; scope "public" returns the visible ones only. */
  sections(): Promise<Row<"section">[]>;
  /** Active places of worship, headquarters first. */
  branches(): Promise<Row<"branch">[]>;
  navigation(): Promise<Row<"nav">[]>;
  announcements(): Promise<Row<"announcement">[]>;
  series(): Promise<Row<"series">[]>;
  sermons(query: SermonQuery, pageSize: number): Promise<Counted<Row<"sermon">>>;
  sermonBySlug(slug: string): Promise<Row<"sermon"> | null>;
  speakers(): Promise<string[]>;
  events(): Promise<Row<"event">[]>;
  eventBySlug(slug: string): Promise<Row<"event"> | null>;
  pages(type: "page" | "article", page: number, pageSize: number): Promise<Counted<Row<"page">>>;
  pageBySlug(slug: string): Promise<Row<"page"> | null>;
}

/** Extra reads of the staff area. */
export interface StaffSource extends ContentSource {
  list<T extends WorkflowTable>(table: T): Promise<Tables<T>[]>;
  byId<T extends WorkflowTable>(table: T, id: string): Promise<Tables<T> | null>;
  revisions(table: WorkflowTable, id: string): Promise<Row<"revision">[]>;
  inquiries(): Promise<Row<"inquiry">[]>;
  allMedia(): Promise<Row<"media">[]>;
}

export interface Dataset {
  profile: Row<"profile"> | null;
  media: Row<"media">[];
  schedules: Row<"schedule">[];
  sections: Row<"section">[];
  branches: Row<"branch">[];
  navigation: Row<"nav">[];
  announcements: Row<"announcement">[];
  series: Row<"series">[];
  sermons: Row<"sermon">[];
  events: Row<"event">[];
  pages: Row<"page">[];
  inquiries: Row<"inquiry">[];
  revisions: Row<"revision">[];
}
