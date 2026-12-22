"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, staffContext } from "@/modules/members/context";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();
const uuid = (value: string) => UUID_SCHEMA.safeParse(value).success;

/** A time someone else holds is a clash, not a duplicate record. */
const refusal = (error: { code?: string; message?: string }) => (error.code === "23505" ? fail("conflict") : failure(error));

/** The office puts someone on the list: for a day to come, or already there. */
export async function bookInterview(formData: FormData): Promise<ActionResult> {
  const branchId = text(formData, "branch_id");
  const arrived = formData.get("arrived") === "on";
  const values = { person_id: text(formData, "person_id"), name: text(formData, "name"), on: text(formData, "on"), time: text(formData, "time") };
  const fields: Record<string, string> = {};
  if (!values.person_id && values.name.length < 2) fields.name = "required";
  if (!arrived && !DAY.test(values.on)) fields.on = "dateInvalid";
  if (values.time && !TIME.test(values.time)) fields.time = "timeInvalid";
  if (Object.keys(fields).length || !uuid(branchId) || (values.person_id && !uuid(values.person_id))) return fail("invalid", fields);
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("book_interview", {
    p_organization_id: context.organizationId,
    p_branch_id: branchId,
    p: { ...values, phone: text(formData, "phone"), occupation: text(formData, "occupation"), with: text(formData, "with"), topic: text(formData, "topic"), arrived: String(arrived) },
  });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: data };
}

const ACTION = z.enum(["arrive", "undo", "missed", "cancel", "move", "start", "finish"]);

/** One step for someone on the list. "start" returns the interview sheet to open. */
export async function actOnBooking(id: string, action: z.infer<typeof ACTION>, formData: FormData): Promise<ActionResult> {
  if (!uuid(id) || !ACTION.safeParse(action).success) return fail("invalid");
  const on = text(formData, "on");
  const time = text(formData, "time");
  if (action === "move" && (!DAY.test(on) || (time && !TIME.test(time)))) return fail("invalid", { on: "dateInvalid" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("act_interview_booking", { p_id: id, p_action: action, ...(action === "move" ? { p_on: on, ...(time ? { p_time: time } : {}) } : {}) });
  if (error) return refusal(error);
  refresh();
  return { ok: true, id: data };
}

/** A member books from their own space. */
export async function bookMyInterview(formData: FormData): Promise<ActionResult> {
  const on = text(formData, "on");
  const time = text(formData, "time");
  if (!DAY.test(on)) return fail("invalid", { on: "dateInvalid" });
  if (time && !TIME.test(time)) return fail("invalid", { time: "timeInvalid" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const counselor = text(formData, "with").slice(0, 120);
  const topic = text(formData, "topic").slice(0, 1200);
  const { error } = await context.supabase.rpc("book_my_interview", {
    p_organization_id: context.organizationId,
    p_on: on,
    ...(time ? { p_time: time } : {}),
    ...(counselor ? { p_counselor: counselor } : {}),
    ...(topic ? { p_topic: topic } : {}),
  });
  if (error) return refusal(error);
  refresh();
  return { ok: true };
}

export async function actOnMyBooking(id: string, action: "arrive" | "cancel"): Promise<ActionResult> {
  if (!uuid(id)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error } = await context.supabase.rpc("act_my_interview_booking", { p_id: id, p_action: action });
  if (error) return failure(error);
  refresh();
  return { ok: true };
}
