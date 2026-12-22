"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext } from "./context";

const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
type Kind = "person" | "household";

/** Keeps the record chosen and merges the other one into it (the other is archived). */
// The form data is not used: everything is in the bound arguments.
export async function mergeDuplicate(kind: Kind, keepId: string, dropId: string, _form?: FormData): Promise<ActionResult> {
  void _form;
  if (!validId(keepId) || !validId(dropId) || keepId === dropId) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc(kind === "person" ? "merge_persons" : "merge_households", { p_keep: keepId, p_drop: dropId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: keepId };
}

/** "These are two different people (or families)": the pair is no longer suggested. */
export async function dismissDuplicate(kind: Kind, firstId: string, secondId: string, _form?: FormData): Promise<ActionResult> {
  void _form;
  if (!validId(firstId) || !validId(secondId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("dismiss_duplicate", { p_kind: kind, p_first: firstId, p_second: secondId });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: firstId };
}
