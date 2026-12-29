"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";

export async function addNote(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const body = (form.body ?? "").trim();
  if (body.length < 2) return fail("invalid", { body: "required" });
  const to = ["general", "finance", "social"].includes(form.addressed_to ?? "") ? form.addressed_to! : "general";
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("direction_note_add", { p_organization_id: context.organizationId, p_to: to, p_body: body.slice(0, 2000), p_author: (form.author ?? "").trim() || null });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: data ?? undefined };
}

export async function removeNote(noteId: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(noteId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("direction_note_remove", { p_note: noteId });
  if (error) return failure(error);
  refresh();
  return { ok: true };
}
