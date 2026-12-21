"use server";
import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { zonedInstant } from "@/modules/operations/model";
import { AUDIENCES, CAPTURE_METHODS, CHANNELS, PERSON_TYPES, TOPICS } from "./model";

const validId = (id: unknown): id is string => typeof id === "string" && UUID_SCHEMA.safeParse(id).success;
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const required = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? "tooShort" : "required").max(max, "tooLong");
const optionalEmail = z.string().trim().max(200, "tooLong").default("").pipe(z.union([z.literal(""), z.email("emailInvalid")])).transform((value) => value.toLowerCase() || null);
const checked = z.union([z.boolean(), z.string()]).default("").transform((value) => value === true || value === "on" || value === "true");

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
type Run = { error: { code?: string; message?: string } | null; data?: unknown };
async function write<S extends z.ZodType>(schema: S | null, formData: FormData | null, run: (context: Context, values: z.infer<S>) => PromiseLike<Run>): Promise<ActionResult> {
  const parsed = schema && formData ? schema.safeParse(readForm(formData)) : null;
  if (parsed && !parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error, data } = await run(context, (parsed?.data ?? {}) as z.infer<S>);
  if (error) return failure(error);
  const id = typeof data === "string" ? data : "ok";
  refresh();
  return { ok: true, id };
}
const done = (result: Run): Run => (result.error ? result : { error: null, data: "ok" });

// Settings ----------------------------------------------------------------------------------------
const settingsSchema = z.object({
  sender_name: required(80, 2),
  from_email: optionalEmail,
  reply_to: optionalEmail,
  site_url: z.string().trim().max(200, "tooLong").default("").pipe(z.string().regex(/^(https:\/\/[A-Za-z0-9.-]+(:\d{2,5})?\/?)?$/, "urlInvalid")).transform((value) => value || null),
  email_enabled: checked,
  daily_cap: z.coerce.number("amountInvalid").int("amountInvalid").min(1, "amountInvalid").max(100000, "amountInvalid"),
});
export async function saveCommsSettings(formData: FormData): Promise<ActionResult> {
  return write(settingsSchema, formData, (context, values) =>
    context.supabase.rpc("comm_save_settings", {
      p_organization_id: context.organizationId, p_sender_name: values.sender_name, p_from_email: values.from_email, p_reply_to: values.reply_to,
      p_site_url: values.site_url, p_email_enabled: values.email_enabled, p_daily_cap: values.daily_cap,
    }).then(done),
  );
}

// Templates ---------------------------------------------------------------------------------------
const templateSchema = z.object({ name: required(80, 2), topic: option(TOPICS), subject: required(160, 2), body: required(8000, 2), active: checked });
export async function saveTemplate(templateId: string | null, formData: FormData): Promise<ActionResult> {
  if (templateId !== null && !validId(templateId)) return fail("invalid");
  return write(templateSchema, formData, (context, values) =>
    templateId
      ? context.supabase.from("comm_templates").update(values).eq("id", templateId).select("id").maybeSingle().then((r) => (r.error ? r : r.data ? { error: null, data: r.data.id } : { error: { code: "42501" } }))
      : context.supabase.from("comm_templates").insert({ ...values, organization_id: context.organizationId }).select("id").single().then((r) => (r.error ? r : { error: null, data: r.data.id })),
  );
}

// Messages ----------------------------------------------------------------------------------------
const messageSchema = z.object({
  audience: option(AUDIENCES),
  branch_id: optionalUuid,
  ministry_id: optionalUuid,
  group_id: optionalUuid,
  class_id: optionalUuid,
  topic: option(TOPICS),
  subject: required(160, 2),
  body: required(8000, 2),
  send_date: z.string().trim().default(""),
  send_time: z.string().trim().default(""),
  time_zone: z.string().max(60).default("UTC"),
});
export async function saveMessage(messageId: string | null, formData: FormData): Promise<ActionResult> {
  if (messageId !== null && !validId(messageId)) return fail("invalid");
  const parsed = messageSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const values = parsed.data;
  const channels = formData.getAll("channels").filter((value): value is (typeof CHANNELS)[number] => typeof value === "string" && (CHANNELS as readonly string[]).includes(value));
  if (channels.length === 0) return fail("invalid", { channels: "required" });
  const personTypes = formData.getAll("person_types").filter((value): value is string => typeof value === "string" && (PERSON_TYPES as readonly string[]).includes(value));
  const people = formData.getAll("people").filter(validId);
  if (values.audience === "people" && people.length === 0) return fail("invalid", { people: "required" });
  const need = { branch: values.branch_id, ministry: values.ministry_id, group: values.group_id, class: values.class_id } as Record<string, string | null>;
  if (values.audience in need && !need[values.audience]) return fail("invalid", { [`${values.audience}_id`]: "required" });
  let scheduled: string | null = null;
  if (values.send_date || values.send_time) {
    scheduled = zonedInstant(values.send_date, values.send_time || "08:00", values.time_zone);
    if (!scheduled) return fail("invalid", { send_date: "dateInvalid" });
  }
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("comm_save_message", {
    p_id: messageId, p_organization_id: context.organizationId, p_audience: values.audience, p_branch: values.branch_id, p_ministry: values.ministry_id,
    p_group: values.group_id, p_class: values.class_id, p_person_types: personTypes.length ? personTypes : null, p_topic: values.topic,
    p_subject: values.subject, p_body: values.body, p_channels: channels, p_scheduled_for: scheduled, p_people: values.audience === "people" ? people : null,
  });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: data ?? "ok" };
}

export async function submitMessage(messageId: string): Promise<ActionResult> {
  if (!validId(messageId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("comm_submit_message", { p_message: messageId }).then((r) => (r.error ? r : { error: null, data: r.data ?? "ok" })));
}

const decisionSchema = z.object({ decision: option(["approved", "returned"] as const), reason: z.string().trim().max(500, "tooLong").default("") });
export async function decideMessage(messageId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(messageId)) return fail("invalid");
  return write(decisionSchema, formData, (context, values) =>
    context.supabase.rpc("comm_decide_message", { p_message: messageId, p_decision: values.decision, p_reason: values.reason || null }).then(done),
  );
}

export async function cancelMessage(messageId: string): Promise<ActionResult> {
  if (!validId(messageId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("comm_cancel_message", { p_message: messageId }).then(done));
}

export async function stopMessage(messageId: string): Promise<ActionResult> {
  if (!validId(messageId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("comm_stop_message", { p_message: messageId }).then(done));
}

// Consent -----------------------------------------------------------------------------------------
const consentSchema = z.object({ topic: option(TOPICS), granted: option(["yes", "no"] as const), captured_via: option(CAPTURE_METHODS) });
export async function recordConsent(personId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(personId)) return fail("invalid");
  return write(consentSchema, formData, (context, values) =>
    context.supabase.rpc("comm_record_consent", { p_person: personId, p_topic: values.topic, p_channel: "email", p_granted: values.granted === "yes", p_captured_via: values.captured_via }).then(done),
  );
}

/** The signed-in person's own e-mail choices: every topic sent at once. */
export async function saveMyPreferences(formData: FormData): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const wanted = new Set(formData.getAll("email").filter((value): value is string => typeof value === "string"));
  for (const topic of TOPICS) {
    const { error } = await context.supabase.rpc("comm_set_my_consent", { p_organization_id: context.organizationId, p_topic: topic, p_channel: "email", p_granted: wanted.has(topic) });
    if (error) return failure(error);
  }
  refresh();
  return { ok: true, id: "ok" };
}

// Inbox -------------------------------------------------------------------------------------------
export async function markRead(notificationId: string | null): Promise<ActionResult> {
  if (notificationId !== null && !validId(notificationId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("comm_mark_read", { p_ids: notificationId ? [notificationId] : null }).then(done));
}
