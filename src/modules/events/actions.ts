"use server";
import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { zonedInstant } from "@/modules/operations/model";
import { cleanCode, CURRENCIES, KINDS, METHODS, MODES, TASK_CATEGORIES, type CheckInResult } from "./model";
import { siteInfoSchema, writeSiteInfo } from "./site-info";

const validId = (id: unknown): id is string => typeof id === "string" && UUID_SCHEMA.safeParse(id).success;
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const uuid = z.string().refine(validId, "required");
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const required = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? "tooShort" : "required").max(max, "tooLong");
const optionalText = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const checked = z.union([z.boolean(), z.string()]).default("").transform((value) => value === true || value === "on" || value === "true");
const optionalInt = (min: number, max: number) =>
  z.string().trim().default("")
    .refine((value) => value === "" || (/^\d+$/.test(value) && Number(value) >= min && Number(value) <= max), "amountInvalid")
    .transform((value) => (value === "" ? null : Number(value)));
const amount = z.coerce.number("amountInvalid").positive("amountInvalid").max(100000000, "amountInvalid");
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const zone = z.string().max(60).default("UTC");

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
type Run = { error: { code?: string; message?: string } | null; data?: unknown };
async function write<S extends z.ZodType>(schema: S | null, formData: FormData | null, run: (context: Context, values: z.infer<S>) => PromiseLike<Run>): Promise<ActionResult> {
  const parsed = schema && formData ? schema.safeParse(readForm(formData)) : null;
  if (parsed && !parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error, data } = await run(context, (parsed?.data ?? {}) as z.infer<S>);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: typeof data === "string" ? data : "ok" };
}
const done = (result: Run): Run => (result.error ? result : { error: null, data: "ok" });
const withId = (result: Run): Run => (result.error ? result : { error: null, data: typeof result.data === "string" ? result.data : "ok" });

/** A local date and time from the form, read in the church's time zone; both empty gives null. */
function instant(date: string, time: string, timeZone: string, fallbackTime = "09:00"): string | null | false {
  if (!date && !time) return null;
  return zonedInstant(date, time || fallbackTime, timeZone) ?? false;
}

// Settings ----------------------------------------------------------------------------------------
const settingsSchema = z.object({ finance_account_id: optionalUuid, public_registration: checked });
export async function saveEventsSettings(formData: FormData): Promise<ActionResult> {
  return write(settingsSchema, formData, (context, values) =>
    context.supabase.rpc("ev_save_settings", { p_organization_id: context.organizationId, p_finance_account: values.finance_account_id, p_public_registration: values.public_registration }).then(done),
  );
}

// New event ---------------------------------------------------------------------------------------
const createSchema = z.object({
  title_fr: z.string().trim().max(160, "tooLong").default(""),
  title_en: z.string().trim().max(160, "tooLong").default(""),
  branch_id: uuid,
  church_wide: checked,
  ministry_id: optionalUuid,
  kind: option(KINDS),
  venue: optionalText(200),
  start_date: isoDate,
  start_time: z.string().trim().default(""),
  end_date: z.string().trim().default(""),
  end_time: z.string().trim().default(""),
  is_public: checked,
  time_zone: zone,
});
export async function createEvent(formData: FormData): Promise<ActionResult> {
  const parsed = createSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const v = parsed.data;
  if (!v.title_fr && !v.title_en) return fail("invalid", { title_fr: "required" });
  const starts = instant(v.start_date, v.start_time, v.time_zone);
  if (!starts) return fail("invalid", { start_date: "dateInvalid" });
  const ends = v.end_date || v.end_time ? instant(v.end_date || v.start_date, v.end_time, v.time_zone, "23:00") : null;
  if (ends === false || (ends && ends <= starts)) return fail("invalid", { end_date: "dateInvalid" });
  const site = siteInfoSchema.safeParse(readForm(formData));
  if (!site.success) return fail("invalid", fieldErrors(site.error));
  return write(null, null, async (context) => {
    const created = withId(await context.supabase.rpc("ev_create_event", {
      p_organization_id: context.organizationId, p_branch: v.branch_id, p_church_wide: v.church_wide, p_title_fr: v.title_fr || null, p_title_en: v.title_en || null,
      p_venue: v.venue, p_starts_at: starts, p_ends_at: ends || null, p_is_public: v.is_public, p_kind: v.kind, p_ministry: v.ministry_id,
    }));
    // The poster and the website details go with the new event.
    const info = site.data;
    if (!created.error && typeof created.data === "string" && (info.poster || info.theme || info.speakers || info.verse || info.schedule || info.invitation)) {
      const { data: plan } = await context.supabase.from("ev_plans").select("event_id").eq("id", created.data).maybeSingle();
      if (plan?.event_id) {
        const error = await writeSiteInfo(context, plan.event_id, info);
        if (error) console.error("[events] poster", error.code, error.message);
      }
    }
    return created;
  });
}

const planEventSchema = z.object({ event_id: uuid, branch_id: uuid, kind: option(KINDS) });
export async function planExistingEvent(formData: FormData): Promise<ActionResult> {
  return write(planEventSchema, formData, (context, values) =>
    context.supabase.rpc("ev_plan_event", { p_event: values.event_id, p_branch: values.branch_id, p_kind: values.kind }).then(withId),
  );
}

// The plan ----------------------------------------------------------------------------------------
const planSchema = z.object({
  title_fr: z.string().trim().max(160, "tooLong").default(""),
  title_en: z.string().trim().max(160, "tooLong").default(""),
  venue: optionalText(200),
  start_date: z.string().trim().default(""),
  start_time: z.string().trim().default(""),
  end_date: z.string().trim().default(""),
  end_time: z.string().trim().default(""),
  is_public: checked,
  kind: option(KINDS),
  organiser_name: optionalText(120),
  expected: optionalInt(0, 1000000),
  mode: option(MODES),
  opens_date: z.string().trim().default(""),
  opens_time: z.string().trim().default(""),
  closes_date: z.string().trim().default(""),
  closes_time: z.string().trim().default(""),
  capacity: optionalInt(1, 1000000),
  waitlist: checked,
  max_guests: z.coerce.number("amountInvalid").int("amountInvalid").min(0, "amountInvalid").max(10, "amountInvalid").default(0),
  fee: z.string().trim().default("")
    .refine((value) => value === "" || (/^\d+(\.\d{1,2})?$/.test(value) && Number(value) <= 100000000), "amountInvalid")
    .transform((value) => (value === "" ? 0 : Number(value))),
  currency: option(CURRENCIES),
  time_zone: zone,
});
export async function savePlan(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const parsed = planSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const v = parsed.data;
  const starts = v.start_date ? instant(v.start_date, v.start_time, v.time_zone) : null;
  if (starts === false) return fail("invalid", { start_date: "dateInvalid" });
  const ends = v.end_date || v.end_time ? instant(v.end_date || v.start_date, v.end_time, v.time_zone, "23:00") : null;
  if (ends === false || (ends && starts && ends <= starts)) return fail("invalid", { end_date: "dateInvalid" });
  const opens = instant(v.opens_date, v.opens_time, v.time_zone, "00:00");
  const closes = instant(v.closes_date, v.closes_time, v.time_zone, "23:59");
  if (opens === false) return fail("invalid", { opens_date: "dateInvalid" });
  if (closes === false || (opens && closes && closes <= opens)) return fail("invalid", { closes_date: "dateInvalid" });
  return write(null, null, (context) =>
    context.supabase.rpc("ev_save_plan", {
      p_plan: planId, p_title_fr: v.title_fr || null, p_title_en: v.title_en || null, p_venue: v.venue, p_starts_at: starts, p_ends_at: ends || null,
      p_is_public: v.is_public, p_kind: v.kind, p_organiser_name: v.organiser_name, p_expected: v.expected, p_mode: v.mode, p_opens: opens, p_closes: closes,
      p_capacity: v.capacity, p_waitlist: v.waitlist, p_max_guests: v.max_guests, p_fee: v.fee, p_currency: v.currency,
    }).then(done),
  );
}

export async function submitPlan(planId: string): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_submit_plan", { p_plan: planId }).then(done));
}

const decisionSchema = z.object({ decision: option(["approved", "returned"] as const), reason: z.string().trim().max(500, "tooLong").default("") });
export async function decidePlan(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(decisionSchema, formData, (context, values) => {
    if (values.decision === "returned" && !values.reason) return Promise.resolve({ error: { code: "22023" } });
    return context.supabase.rpc("ev_decide_plan", { p_plan: planId, p_decision: values.decision, p_reason: values.reason || null }).then(done);
  });
}

export async function cancelPlan(planId: string): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_cancel_plan", { p_plan: planId }).then(done));
}

const closeSchema = z.object({ summary: optionalText(3000) });
export async function closePlan(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(closeSchema, formData, (context, values) => context.supabase.rpc("ev_close_plan", { p_plan: planId, p_summary: values.summary }).then(done));
}

// Programme, team, budget ---------------------------------------------------------------------------
const programmeSchema = z.object({ date: z.string().trim().default(""), time: z.string().trim().default(""), title: required(160), speaker: optionalText(120), note: optionalText(300), time_zone: zone });
export async function addProgrammeItem(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const parsed = programmeSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const v = parsed.data;
  const at = v.date && v.time ? zonedInstant(v.date, v.time, v.time_zone) : null;
  if ((v.date || v.time) && !at) return fail("invalid", { time: "dateInvalid" });
  return write(null, null, (context) =>
    context.supabase.rpc("ev_add_programme", { p_plan: planId, p_starts_at: at, p_title: v.title, p_speaker: v.speaker, p_note: v.note }).then(done),
  );
}
export async function removeProgrammeItem(itemId: string): Promise<ActionResult> {
  if (!validId(itemId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_remove_programme", { p_item: itemId }).then(done));
}

const teamSchema = z.object({ person_id: uuid, role: required(80, 2) });
export async function addTeamMember(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(teamSchema, formData, (context, values) => context.supabase.rpc("ev_add_team", { p_plan: planId, p_person: values.person_id, p_role: values.role }).then(done));
}
export async function removeTeamMember(memberId: string): Promise<ActionResult> {
  if (!validId(memberId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_remove_team", { p_member: memberId }).then(done));
}
export async function answerTeam(memberId: string, accept: boolean): Promise<ActionResult> {
  if (!validId(memberId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_answer_team", { p_member: memberId, p_accept: accept }).then(done));
}

const budgetSchema = z.object({ direction: option(["in", "out"] as const), label: required(160, 2), amount, currency: option(CURRENCIES) });
export async function addBudgetLine(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(budgetSchema, formData, (context, values) =>
    context.supabase.rpc("ev_add_budget_line", { p_plan: planId, p_direction: values.direction, p_label: values.label, p_amount: values.amount, p_currency: values.currency }).then(done),
  );
}
export async function removeBudgetLine(lineId: string): Promise<ActionResult> {
  if (!validId(lineId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_remove_budget_line", { p_line: lineId }).then(done));
}

// Rooms and tasks ---------------------------------------------------------------------------------
const bookingSchema = z.object({ resource_id: uuid, date: isoDate, from: z.string().trim().regex(/^\d{2}:\d{2}$/, "dateInvalid"), to: z.string().trim().regex(/^\d{2}:\d{2}$/, "dateInvalid"), time_zone: zone });
export async function requestBooking(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const parsed = bookingSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const v = parsed.data;
  const starts = zonedInstant(v.date, v.from, v.time_zone);
  const ends = zonedInstant(v.date, v.to, v.time_zone);
  if (!starts || !ends || ends <= starts) return fail("invalid", { to: "dateInvalid" });
  return write(null, null, (context) => context.supabase.rpc("ev_request_booking", { p_plan: planId, p_resource: v.resource_id, p_starts: starts, p_ends: ends }).then(done));
}

const taskSchema = z.object({ category: option(TASK_CATEGORIES), title: required(160), person_id: optionalUuid, due_on: z.string().trim().default("").pipe(z.union([z.literal(""), isoDate])).transform((value) => value || null) });
export async function addTask(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(taskSchema, formData, (context, values) =>
    context.supabase.rpc("ev_add_task", { p_plan: planId, p_category: values.category, p_title: values.title, p_person: values.person_id, p_due: values.due_on }).then(done),
  );
}

// Registrations ------------------------------------------------------------------------------------
const staffRegistrationSchema = z.object({
  person_id: optionalUuid,
  first_name: optionalText(80),
  last_name: optionalText(80),
  phone: optionalText(40),
  email: z.string().trim().max(200, "tooLong").default("").pipe(z.union([z.literal(""), z.email("emailInvalid")])).transform((value) => value.toLowerCase() || null),
  guests: z.coerce.number("amountInvalid").int("amountInvalid").min(0, "amountInvalid").max(10, "amountInvalid").default(0),
});
export async function registerByStaff(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  const parsed = staffRegistrationSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const v = parsed.data;
  if (!v.person_id && (!v.first_name || !v.last_name)) return fail("invalid", { first_name: "required" });
  if (!v.person_id && !v.phone && !v.email) return fail("invalid", { phone: "required" });
  return write(null, null, (context) =>
    context.supabase.rpc("ev_register_staff", {
      p_plan: planId, p_person: v.person_id, p_first: v.first_name, p_last: v.last_name, p_phone: v.phone, p_email: v.email, p_guests: v.guests,
    }).then(withId),
  );
}

export async function cancelRegistration(registrationId: string): Promise<ActionResult> {
  if (!validId(registrationId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_cancel_registration", { p_registration: registrationId }).then(done));
}

const paymentSchema = z.object({ amount, currency: option(CURRENCIES), received_on: isoDate, method: option(METHODS), reference: optionalText(120) });
export async function recordPayment(registrationId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(registrationId)) return fail("invalid");
  return write(paymentSchema, formData, (context, values) =>
    context.supabase.rpc("ev_record_payment", {
      p_registration: registrationId, p_amount: values.amount, p_currency: values.currency, p_received_on: values.received_on, p_method: values.method, p_reference: values.reference,
    }).then(withId),
  );
}

export async function undoCheckIn(registrationId: string): Promise<ActionResult> {
  if (!validId(registrationId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("ev_undo_check_in", { p_registration: registrationId }).then(done));
}

/** The door: a scanned or typed code, or a name ticked on the list. Answers what to tell the person at the door. */
export async function checkIn(planId: string, input: { code?: string; registrationId?: string }): Promise<CheckInResult | { status: "error"; reason: string }> {
  if (!validId(planId)) return { status: "error", reason: "invalid" };
  const code = input.code ? cleanCode(input.code) : null;
  const registrationId = input.registrationId && validId(input.registrationId) ? input.registrationId : null;
  if (!code && !registrationId) return { status: "not_found" };
  const context = await staffContext();
  if (!context.ok) return { status: "error", reason: context.result.error };
  const { data, error } = await context.supabase.rpc("ev_check_in", { p_plan: planId, p_code: code, p_registration: registrationId });
  if (error) {
    return { status: "error", reason: failure(error).error };
  }
  refresh();
  return data as unknown as CheckInResult;
}

// Members ----------------------------------------------------------------------------------------
const meSchema = z.object({ guests: z.coerce.number("amountInvalid").int("amountInvalid").min(0, "amountInvalid").max(10, "amountInvalid").default(0) });
export async function registerMe(planId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return write(meSchema, formData, (context, values) =>
    context.supabase.rpc("ev_register_me", { p_plan: planId, p_guests: values.guests }).then((r) => {
      if (r.error) return r;
      const status = (r.data as { status?: string } | null)?.status;
      return status === "already_contact" ? { error: { code: "23505" } } : { error: null, data: "ok" };
    }),
  );
}
