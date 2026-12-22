import "server-only";
import * as z from "zod";
import type { staffContext } from "@/modules/members/context";

export const POSTER = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const optional = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);

/** The website details of an event, as sent by the poster fields. */
export const siteInfoSchema = z.object({
  poster: z.string().default("").refine((value) => value === "" || (value.length <= 700_000 && POSTER.test(value)), "fileType"),
  poster_remove: z.string().default(""),
  theme: optional(300),
  speakers: optional(300),
  verse: optional(500),
  verse_ref: optional(80),
  schedule: optional(600),
  invitation: optional(1200),
});
export type SiteInfoValues = z.infer<typeof siteInfoSchema>;

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;

/** Writes the poster and website details of one event (row-level security checks the right to manage it). */
export async function writeSiteInfo(context: Context, eventId: string, values: SiteInfoValues): Promise<{ code?: string; message?: string } | null> {
  const row: Record<string, unknown> = {
    organization_id: context.organizationId,
    event_id: eventId,
    theme: values.theme,
    speakers: values.speakers,
    verse: values.verse,
    verse_ref: values.verse_ref,
    schedule: values.schedule,
    invitation: values.invitation,
  };
  if (values.poster) {
    row.poster = values.poster;
    row.poster_updated_at = new Date().toISOString();
  } else if (values.poster_remove === "1") {
    row.poster = null;
    row.poster_updated_at = new Date().toISOString();
  }
  const { error } = await context.supabase.from("event_site_info").upsert(row as never, { onConflict: "event_id" });
  return error;
}

