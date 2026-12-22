"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext, type Failure } from "@/modules/members/context";
import { isRecycleKind, type RecyclePreview } from "./model";

/*
 * Records created by mistake. Who may delete what, what leaves with a record and
 * what holds it back are decided by the database; nothing is lost: a deleted
 * record waits in the bin.
 */

const valid = (kind: string, id: string) => isRecycleKind(kind) && UUID_SCHEMA.safeParse(id).success;

export async function previewDelete(kind: string, id: string): Promise<{ ok: true; preview: RecyclePreview } | Failure> {
  if (!valid(kind, id)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("recycle_preview", { p_organization_id: context.organizationId, p_kind: kind, p_id: id });
  if (error) return failure(error);
  return { ok: true, preview: data as unknown as RecyclePreview };
}

export async function deleteRecord(kind: string, id: string, reason: string): Promise<ActionResult> {
  if (!valid(kind, id)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("recycle_delete", { p_organization_id: context.organizationId, p_kind: kind, p_id: id, p_reason: reason.slice(0, 500) });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: data };
}

export async function restoreRecord(binId: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(binId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("recycle_restore", { p_bin: binId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: data };
}

export async function purgeRecord(binId: string): Promise<ActionResult> {
  if (!UUID_SCHEMA.safeParse(binId).success) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("recycle_purge", { p_bin: binId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: binId };
}
