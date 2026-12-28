"use server";
import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext } from "./context";

const BUCKET = "member-photos";
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 3 * 1024 * 1024;

/**
 * Puts a photo on a member's record (for the membership card). Stored privately
 * at "<church>/<person>/<file>"; the database decides who may do it (the church
 * office of the person's church) and who may see it.
 */
export async function uploadMemberPhoto(personId: string, formData: FormData): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(personId).success) return fail("invalid");
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return fail("invalid", { photo: "fileRequired" });
  if (!TYPES[file.type]) return fail("invalid", { photo: "fileType" });
  if (file.size > MAX_BYTES) return fail("invalid", { photo: "fileTooLarge" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: person, error } = await context.supabase.from("persons").select("id, organization_id, photo_path").eq("id", personId).maybeSingle();
  if (error) return failure(error);
  if (!person) return fail("notAllowed");
  const path = `${person.organization_id}/${person.id}/${Date.now().toString(36)}.${TYPES[file.type]}`;
  const upload = await context.supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (upload.error) {
    console.error("[members] photo", upload.error.message);
    return fail(/row-level security|not authorized|403/i.test(upload.error.message) ? "notAllowed" : "failed");
  }
  const saved = await context.supabase.from("persons").update({ photo_path: path }).eq("id", person.id).select("id").maybeSingle();
  if (saved.error || !saved.data) {
    await context.supabase.storage.from(BUCKET).remove([path]);
    return saved.error ? failure(saved.error) : fail("notAllowed");
  }
  if (person.photo_path) await context.supabase.storage.from(BUCKET).remove([person.photo_path]);
  // The first photo makes the card: it is then valid to the end of next year.
  const { data: member } = await context.supabase.from("members").select("id, card_valid_until").eq("person_id", person.id).is("archived_at", null).maybeSingle();
  if (member && !member.card_valid_until) {
    const card = await context.supabase.rpc("renew_member_card", { p_member: member.id });
    if (card.error) console.error("[members] card validity", card.error.code, card.error.message);
  }
  refresh();
  return { ok: true, id: person.id };
}

/** Takes the photo off a member's record. */
export async function removeMemberPhoto(personId: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(personId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: person } = await context.supabase.from("persons").select("id, photo_path").eq("id", personId).maybeSingle();
  if (!person?.photo_path) return fail("notAllowed");
  const saved = await context.supabase.from("persons").update({ photo_path: null }).eq("id", person.id).select("id").maybeSingle();
  if (saved.error || !saved.data) return saved.error ? failure(saved.error) : fail("notAllowed");
  await context.supabase.storage.from(BUCKET).remove([person.photo_path]);
  refresh();
  return { ok: true, id: person.id };
}
