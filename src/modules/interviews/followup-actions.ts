"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext } from "@/modules/members/context";
import { chosenNeeds, normaliseLabel } from "./people";

const uuid = (value: string) => UUID_SCHEMA.safeParse(value).success;
const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const people = (formData: FormData) => formData.getAll("people").map(String).filter((value) => /^(m:[0-9a-f-]{36}|x:.{1,160})$/i.test(value)).slice(0, 300);

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
async function run(call: (context: Context) => PromiseLike<{ data?: unknown; error: { code?: string; message?: string } | null }>): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await call(context);
  if (error) return failure(error);
  if (data === null) return fail("notAllowed");
  refresh();
  return { ok: true, id: typeof data === "string" ? data : "ok" };
}

/** Puts one or several people under a need, new or known. */
export async function groupPeople(formData: FormData): Promise<ActionResult> {
  const name = normaliseLabel(text(formData, "need"), []);
  const chosen = people(formData);
  if (!name) return fail("invalid", { need: "required" });
  if (name.length > 40) return fail("invalid", { need: "tooLong" });
  if (chosen.length === 0 && formData.get("needs_people") === "1") return fail("invalid", { people_search: "required" });
  const branch = text(formData, "branch_id");
  return run((context) => context.supabase.rpc("group_people_under_need", { p_organization_id: context.organizationId, p_name: name, p_people: chosen, ...(uuid(branch) ? { p_branch_id: branch } : {}) }));
}

/** Puts one person in several groups at once. */
export async function joinNeeds(formData: FormData): Promise<ActionResult> {
  const names = chosenNeeds(formData.getAll("also").map(String));
  const chosen = people(formData);
  if (names.length === 0) return fail("invalid", { also: "required" });
  if (names.length > 20 || names.some((name) => name.length > 40)) return fail("invalid", { also: "tooLong" });
  if (chosen.length === 0) return fail("invalid");
  const branch = text(formData, "branch_id");
  return run((context) => context.supabase.rpc("group_people_under_needs", { p_organization_id: context.organizationId, p_names: names, p_people: chosen, ...(uuid(branch) ? { p_branch_id: branch } : {}) }));
}

export async function setNeedStatus(id: string, status: "open" | "resolved"): Promise<ActionResult> {
  if (!uuid(id) || !["open", "resolved"].includes(status)) return fail("invalid");
  return run((context) => context.supabase.from("pastoral_need_people").update({ status }).eq("id", id).select("id").maybeSingle());
}

export async function leaveNeed(id: string): Promise<ActionResult> {
  if (!uuid(id)) return fail("invalid");
  return run((context) => context.supabase.from("pastoral_need_people").delete().eq("id", id).select("id").maybeSingle());
}

export async function renameNeed(id: string, formData: FormData): Promise<ActionResult> {
  const name = normaliseLabel(text(formData, "name"), []);
  if (!uuid(id)) return fail("invalid");
  if (!name) return fail("invalid", { name: "required" });
  if (name.length > 40) return fail("invalid", { name: "tooLong" });
  return run((context) => context.supabase.rpc("rename_need", { p_need_id: id, p_name: name }));
}

export async function removeNeed(id: string): Promise<ActionResult> {
  if (!uuid(id)) return fail("invalid");
  return run(async (context) => {
    const { error } = await context.supabase.rpc("remove_need", { p_need_id: id });
    return { error };
  });
}

const entrustSchema = z.object({
  assignee: z.string().refine(uuid, "required"),
  instruction: z.string().trim().min(2, "required").max(1000, "tooLong"),
  due_on: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid"),
});

/** Entrusts people to someone: those ticked, or everyone still followed in a need. */
export async function entrust(formData: FormData): Promise<ActionResult> {
  const parsed = entrustSchema.safeParse({ assignee: text(formData, "assignee"), instruction: text(formData, "instruction"), due_on: text(formData, "due_on") });
  if (!parsed.success) return fail("invalid", Object.fromEntries(parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message])));
  const need = text(formData, "need_id");
  const chosen = people(formData);
  if (chosen.length === 0 && !uuid(need)) return fail("invalid");
  return run(async (context) => {
    const { error } = await context.supabase.rpc("entrust_followup", {
      p_organization_id: context.organizationId,
      p: { ...parsed.data, need_id: uuid(need) ? need : "", people: chosen, show_need: formData.get("show_need") === "on" },
    });
    return { error };
  });
}

/** News of a follow-up; `status` also finishes it, hands it back, or opens it again. */
export async function writeNews(id: string, status: "done" | "returned" | "open" | null, formData: FormData): Promise<ActionResult> {
  const step = status ?? (["done", "returned"].includes(text(formData, "step")) ? text(formData, "step") : null);
  const body = text(formData, "body");
  if (!uuid(id)) return fail("invalid");
  if (!body && step !== "done") return fail("invalid", { body: "required" });
  if (body.length > 2000) return fail("invalid", { body: "tooLong" });
  return run(async (context) => {
    const { error } = await context.supabase.rpc("write_followup_news", { p_id: id, p_body: body, ...(step ? { p_status: step } : {}) });
    return { error };
  });
}

export async function withdrawFollowup(id: string): Promise<ActionResult> {
  if (!uuid(id)) return fail("invalid");
  return run(async (context) => {
    const { error } = await context.supabase.rpc("withdraw_followup", { p_id: id });
    return { error };
  });
}
