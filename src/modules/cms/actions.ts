"use server";

import { updateTag } from "next/cache";
import { renderMarkdown } from "@/lib/markdown";
import { getRequestChurch } from "@/lib/tenant/request";
import { PUBLIC_MEDIA_BUCKET } from "@/modules/website/mappers";
import { siteTag } from "@/modules/website/repository";
import { createSupabaseServerClient } from "@/services/supabase/server";
import type { ContentStatus } from "@/services/supabase/types";
import { isSectionCode, SECTION_CODES } from "@/modules/website/sections";
import { COLLECTIONS, isCollectionKey, readForm, validateContent, type CollectionKey } from "./collections";
import {
  fieldErrors,
  inquiryUpdateSchema,
  MEDIA_TYPES,
  mediaSchema,
  navItemSchema,
  profileSchema,
  serviceTimeSchema,
  UUID_SCHEMA,
} from "./schemas";
import { parseSectionForm } from "./section-forms";
import { lookupOrganization } from "@/services/supabase/lookups";

/** Keys of `cms.errors` messages. */
export type ActionError =
  | "notConnected"
  | "signedOut"
  | "invalid"
  | "notAllowed"
  | "slugTaken"
  | "duplicate"
  | "refused"
  | "conflict"
  | "insufficient"
  | "monthClosed"
  | "duplicateReference"
  | "pendingEntries"
  | "noTransfer"
  | "noStock"
  | "failed";
export type ActionResult =
  | { ok: true; id?: string }
  | { ok: false; error: ActionError; fields?: Record<string, string> };

const STATUSES: readonly ContentStatus[] = ["draft", "in_review", "approved", "published", "archived"];

const fail = (error: ActionError, fields?: Record<string, string>): ActionResult => ({ ok: false, error, fields });

/** Maps a PostgreSQL / PostgREST error to a message key. Details stay on the server. */
function failure(error: { code?: string; message?: string }): ActionResult {
  console.error("[cms]", error.code, error.message);
  if (error.code === "23505") return fail("slugTaken", { slug: "slugTaken" });
  if (error.code === "42501" || error.code === "PGRST301") return fail("notAllowed");
  if (error.code === "23514" || error.code === "22023" || error.code === "23503") return fail("refused");
  return fail("failed");
}

/** The signed-in user's own client and the church of the request host. */
async function staffContext() {
  const [church, supabase] = await Promise.all([getRequestChurch(), createSupabaseServerClient()]);
  if (!church || !supabase) return { ok: false, result: fail("notConnected") } as const;

  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    lookupOrganization(church.slug),
  ]);
  const userId = claims?.claims.sub;
  const organizationId = organizations?.[0]?.id;
  if (!userId) return { ok: false, result: fail("signedOut") } as const;
  if (!organizationId) return { ok: false, result: fail("notAllowed") } as const;
  return { ok: true, church, supabase, userId, organizationId } as const;
}

/** A write that matched no row was filtered out by row-level security. */
const confirmed = (result: { data: { id: string } | null; error: { code?: string; message?: string } | null }) =>
  result.error ? failure(result.error) : result.data ? ({ ok: true, id: result.data.id } as const) : fail("notAllowed");

export async function saveContent(collection: CollectionKey, id: string | null, formData: FormData): Promise<ActionResult> {
  if (!isCollectionKey(collection) || (id !== null && !UUID_SCHEMA.safeParse(id).success)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;

  const validated = validateContent(collection, readForm(formData), context.church.timeZone);
  if (!validated.ok) return fail("invalid", validated.fields);

  const table = context.supabase.from(COLLECTIONS[collection].table);
  const result = id
    ? await table
        .update(validated.row as never)
        .eq("id", id)
        .eq("organization_id", context.organizationId)
        .select("id")
        .maybeSingle()
    : await table
        .insert({ ...validated.row, organization_id: context.organizationId } as never)
        .select("id")
        .maybeSingle();
  const outcome = confirmed(result);
  if (outcome.ok) updateTag(siteTag(context.church.slug));
  return outcome;
}

export async function changeStatus(collection: CollectionKey, id: string, to: ContentStatus): Promise<ActionResult> {
  if (!isCollectionKey(collection) || !UUID_SCHEMA.safeParse(id).success || !STATUSES.includes(to)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;

  const { error } = await context.supabase.rpc("set_content_status", {
    entity_table: COLLECTIONS[collection].table,
    entity_id: id,
    new_status: to,
  });
  if (error) return failure(error);
  updateTag(siteTag(context.church.slug));
  return { ok: true, id };
}

export async function saveServiceTime(id: string | null, formData: FormData): Promise<ActionResult> {
  const parsed = serviceTimeSchema.safeParse(readForm(formData));
  if (!parsed.success || (id !== null && !UUID_SCHEMA.safeParse(id).success)) {
    return fail("invalid", parsed.success ? undefined : fieldErrors(parsed.error));
  }
  const context = await staffContext();
  if (!context.ok) return context.result;

  const table = context.supabase.from("service_schedules");
  const outcome = confirmed(
    id
      ? await table.update(parsed.data).eq("id", id).eq("organization_id", context.organizationId).select("id").maybeSingle()
      : await table.insert({ ...parsed.data, organization_id: context.organizationId }).select("id").maybeSingle(),
  );
  if (outcome.ok) updateTag(siteTag(context.church.slug));
  return outcome;
}

export async function saveNavItem(id: string | null, formData: FormData): Promise<ActionResult> {
  const parsed = navItemSchema.safeParse(readForm(formData));
  if (!parsed.success || (id !== null && !UUID_SCHEMA.safeParse(id).success)) {
    return fail("invalid", parsed.success ? undefined : fieldErrors(parsed.error));
  }
  const context = await staffContext();
  if (!context.ok) return context.result;

  const table = context.supabase.from("website_navigation");
  let result;
  if (id) {
    result = await table.update(parsed.data).eq("id", id).eq("organization_id", context.organizationId).select("id").maybeSingle();
  } else {
    const { data: last } = await table
      .select("position")
      .eq("organization_id", context.organizationId)
      .eq("location", parsed.data.location)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    result = await table
      .insert({ ...parsed.data, organization_id: context.organizationId, position: (last?.position ?? -1) + 1 })
      .select("id")
      .maybeSingle();
  }
  const outcome = confirmed(result);
  if (outcome.ok) updateTag(siteTag(context.church.slug));
  return outcome;
}

/** Moves a navigation item one place up or down among the items of its location. */
export async function moveNavItem(id: string, direction: "up" | "down"): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(id).success || (direction !== "up" && direction !== "down")) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;

  const table = () => context.supabase.from("website_navigation");
  const { data: all, error } = await table()
    .select("id, location, position")
    .eq("organization_id", context.organizationId)
    .order("position")
    .order("id");
  if (error) return failure(error);
  const current = all.find((item) => item.id === id);
  const siblings = all.filter((item) => item.location === current?.location);
  const index = siblings.findIndex((item) => item.id === id);
  const target = index + (direction === "up" ? -1 : 1);
  if (!current || target < 0 || target >= siblings.length) return fail("refused");

  // Renumbering the whole list keeps positions unique even if they were not before.
  [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
  for (const [position, item] of siblings.entries()) {
    if (item.position === position) continue;
    const outcome = confirmed(
      await table().update({ position }).eq("id", item.id).eq("organization_id", context.organizationId).select("id").maybeSingle(),
    );
    if (!outcome.ok) return outcome;
  }
  updateTag(siteTag(context.church.slug));
  return { ok: true, id };
}

export async function deleteRow(table: "website_navigation" | "service_schedules", id: string): Promise<ActionResult> {
  if ((table !== "website_navigation" && table !== "service_schedules") || !UUID_SCHEMA.safeParse(id).success) {
    return fail("invalid");
  }
  const context = await staffContext();
  if (!context.ok) return context.result;

  const outcome = confirmed(
    await context.supabase.from(table).delete().eq("id", id).eq("organization_id", context.organizationId).select("id").maybeSingle(),
  );
  if (outcome.ok) updateTag(siteTag(context.church.slug));
  return outcome;
}

export async function saveProfile(formData: FormData): Promise<ActionResult> {
  const parsed = profileSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;

  const result = await context.supabase
    .from("organization_public_profiles")
    .update(parsed.data)
    .eq("organization_id", context.organizationId)
    .select("organization_id")
    .maybeSingle();
  if (result.error) return failure(result.error);
  if (!result.data) return fail("notAllowed");
  updateTag(siteTag(context.church.slug));
  return { ok: true };
}

/**
 * Saves one homepage section (`website_sections`, one row per code). Like the
 * profile it is live at once and needs `cms.publish` for the whole church;
 * unticking "visible" hides the section without losing its text.
 */
export async function saveSection(code: string, formData: FormData): Promise<ActionResult> {
  if (!isSectionCode(code)) return fail("invalid");
  const input = readForm(formData);
  const parsed = parseSectionForm(code, input);
  if (!parsed.ok) return fail("invalid", parsed.fields);
  const context = await staffContext();
  if (!context.ok) return context.result;

  const table = () => context.supabase.from("website_sections");
  const { data: existing, error } = await table()
    .select("id")
    .eq("organization_id", context.organizationId)
    .eq("code", code)
    .maybeSingle();
  if (error) return failure(error);

  const values = { content: parsed.content, is_visible: input.is_visible === "on" };
  const outcome = confirmed(
    existing
      ? await table().update(values).eq("id", existing.id).eq("organization_id", context.organizationId).select("id").maybeSingle()
      : await table()
          .insert({ ...values, organization_id: context.organizationId, code, position: SECTION_CODES.indexOf(code) })
          .select("id")
          .maybeSingle(),
  );
  if (outcome.ok) updateTag(siteTag(context.church.slug));
  return outcome;
}

export async function updateInquiry(id: string, formData: FormData): Promise<ActionResult> {
  const parsed = inquiryUpdateSchema.safeParse(readForm(formData));
  if (!parsed.success || !UUID_SCHEMA.safeParse(id).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;

  const { status, assign } = parsed.data;
  return confirmed(
    await context.supabase
      .from("contact_inquiries")
      .update({ status, ...(assign === "keep" ? {} : { handled_by: assign === "me" ? context.userId : null }) })
      .eq("id", id)
      .eq("organization_id", context.organizationId)
      .select("id")
      .maybeSingle(),
  );
}

/** Uploads an image to the public bucket as the signed-in user, then records it in the media library. */
export async function uploadMedia(formData: FormData): Promise<ActionResult> {
  const parsed = mediaSchema.safeParse({ ...readForm(formData), file: formData.get("file") });
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;

  const { file, alt_fr, alt_en, width, height } = parsed.data;
  const path = `${context.organizationId}/hq/${crypto.randomUUID()}.${MEDIA_TYPES[file.type]}`;
  const bucket = context.supabase.storage.from(PUBLIC_MEDIA_BUCKET);
  const upload = await bucket.upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (upload.error) {
    console.error("[cms] upload", upload.error.message);
    return fail(/row-level security|not authorized|403/i.test(upload.error.message) ? "notAllowed" : "failed");
  }

  const alt = Object.fromEntries(Object.entries({ fr: alt_fr, en: alt_en }).filter(([, value]) => value));
  const outcome = confirmed(
    await context.supabase
      .from("media_assets")
      .insert({
        organization_id: context.organizationId,
        storage_path: path,
        mime_type: file.type,
        bytes: file.size,
        width: width ?? null,
        height: height ?? null,
        alt: Object.keys(alt).length > 0 ? alt : null,
        is_public: true,
      })
      .select("id")
      .maybeSingle(),
  );
  // A file without its library record would be invisible: remove it again.
  if (!outcome.ok) await bucket.remove([path]);
  return outcome;
}

/** Sanitised HTML preview of editor Markdown, rendered by the same code as the public site. */
export async function previewMarkdown(markdown: string): Promise<string> {
  return renderMarkdown(typeof markdown === "string" ? markdown.slice(0, 60_000) : "");
}
