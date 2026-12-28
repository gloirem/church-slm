"use server";

import { refresh } from "next/cache";
import type { ActionResult } from "@/modules/cms/actions";
import { UUID_SCHEMA } from "@/modules/cms/schemas";
import { CURRENCIES, parseAmount } from "@/modules/finance/model";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { hoursDisagree, isKind, isNeedSource, isState, isUnit, isWorkKind, isWorkStatus, KIND_DEFAULTS, OIL_LEVELS, PART_UNITS, USAGES, type UsualJob } from "./model";

type Supabase = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>["supabase"];
type DbError = { code?: string; message?: string };
const validId = (value: string | null | undefined): value is string => UUID_SCHEMA.safeParse(value ?? "").success;
const isDate = (value: string | undefined): value is string => /^\d{4}-\d{2}-\d{2}$/.test(value ?? "") && !Number.isNaN(Date.parse(value ?? ""));
const isTime = (value: string | undefined): value is string => /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? "");
const text = (value: string | undefined, max: number) => (value ?? "").trim().slice(0, max);
const one = (list: readonly string[], value: string | undefined, other: string) => (list.includes(value ?? "") ? value! : other);

/** Reads the numbers of a form: empty stays empty, anything unreadable is noted as an error. */
function reader(form: Record<string, string>) {
  const errors: Record<string, string> = {};
  const decimal = (name: string, digits: number, message = "amountInvalid"): string => {
    const raw = (form[name] ?? "").trim();
    if (!raw) return "";
    if (/^0+([.,]0+)?$/.test(raw)) return "0";
    const value = parseAmount(raw);
    if (value !== null) return String(Math.round(value * 10 ** digits) / 10 ** digits);
    // Smaller than a cent of precision allowed for money: meters and stock keep their own.
    const plain = Number(raw.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
    if (Number.isFinite(plain) && plain >= 0) return String(Math.round(plain * 10 ** digits) / 10 ** digits);
    errors[name] = message;
    return "";
  };
  const whole = (name: string, min: number, max: number): string => {
    const raw = (form[name] ?? "").trim();
    if (!raw) return "";
    const value = Number(raw);
    if (Number.isInteger(value) && value >= min && value <= max) return String(value);
    errors[name] = "numberInvalid";
    return "";
  };
  const date = (name: string): string => {
    const raw = form[name] ?? "";
    if (raw && !isDate(raw)) errors[name] = "dateInvalid";
    return raw;
  };
  return { errors, decimal, whole, date, currency: one(CURRENCIES, form.currency, "USD") };
}

/** What the database refused, said beside the field it is about. */
const REFUSALS: [RegExp, string, string][] = [
  [/meter does not go back/, "meter", "meterBack"],
  [/more than possible/, "meter", "meterTooFast"],
  [/more than the tank/, "litres", "tankOver"],
  [/wrong date or no meter/, "on_date", "meterDate"],
  [/the same hour twice/, "stopped_at", "sameHour"],
  [/bought in the future/, "acquired_on", "futureDate"],
  [/warranty ends/, "warranty_until", "endBeforeStart"],
  [/meter starts in the future/, "meter_since", "futureDate"],
  [/done in the future/, "last_on", "futureDate"],
  [/above the meter/, "last_meter", "aboveMeter"],
  [/finished in the future/, "on_date", "futureDate"],
  [/asset_parts_quantity_check/, "parts", "stockShort"],
  [/amount or date/, "due_on", "pastDate"],
  [/serial number/, "serial", "serialUsed"],
];
async function run(call: (supabase: Supabase) => PromiseLike<{ data: unknown; error: DbError | null }>, id?: string): Promise<ActionResult> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await call(context.supabase);
  if (error) {
    const known = REFUSALS.find(([pattern]) => pattern.test(error.message ?? ""));
    return known ? fail("invalid", { [known[1]]: known[2] }) : failure(error);
  }
  refresh();
  return { ok: true, id: id ?? (typeof data === "string" ? data : undefined) };
}

/** `usual` holds the wording of the usual jobs, in the language of the page. */
export async function saveAsset(assetId: string | null, usual: Partial<Record<UsualJob, string>>, formData: FormData): Promise<ActionResult> {
  if (assetId !== null && !validId(assetId)) return fail("invalid");
  const form = readForm(formData);
  const read = reader(form);
  const { errors } = read;
  if (text(form.name, 160).length < 2) errors.name = "required";
  if (!isKind(form.kind)) errors.kind = "required";
  if (!isState(form.state)) errors.state = "required";
  if (!validId(form.branch_id)) errors.branch_id = "required";
  const metered = form.meter_unit === "h" || form.meter_unit === "km";
  const sheet: Record<string, unknown> = {
    name: text(form.name, 160), kind: form.kind, state: form.state, location: text(form.location, 300), ministry_id: validId(form.ministry_id) ? form.ministry_id : "", lead: text(form.lead, 160), brand: text(form.brand, 160), model: text(form.model, 200),
    serial: text(form.serial, 120), quantity: read.whole("quantity", 1, 100000) || "1", acquired_on: read.date("acquired_on"), value: read.decimal("value", 2), currency: read.currency, supplier: text(form.supplier, 160), warranty_until: read.date("warranty_until"),
    life_years: read.whole("life_years", 1, 100), power: text(form.power, 120), tank_litres: read.decimal("tank_litres", 1), notes: text(form.notes, 2000),
    meter_unit: metered ? form.meter_unit : "", meter_start: metered ? read.decimal("meter_start", 1) : "", meter_since: metered ? read.date("meter_since") : "",
  };
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  if (assetId === null && form.usual === "on" && isKind(form.kind)) {
    sheet.plans = KIND_DEFAULTS[form.kind].jobs.map((job) => ({ label: text(usual[job.key], 200), every: job.every, unit: job.unit }));
  }
  return run((supabase) => supabase.rpc("asset_save", { p_asset: assetId, p_branch: form.branch_id!, p: sheet as never }));
}
export async function removeAsset(assetId: string): Promise<ActionResult> {
  if (!validId(assetId)) return fail("invalid");
  return run((supabase) => supabase.rpc("asset_remove", { p_asset: assetId }), assetId);
}
export async function savePhoto(assetId: string, data: string | null): Promise<ActionResult> {
  if (!validId(assetId) || (data !== null && (typeof data !== "string" || !data.startsWith("data:image/jpeg;base64,") || data.length > 500_000))) return fail("invalid");
  return run((supabase) => supabase.rpc("asset_photo_save", { p_asset: assetId, p_data: data }));
}

export async function savePlan(assetId: string, planId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(assetId) || (planId !== null && !validId(planId))) return fail("invalid");
  const form = readForm(formData);
  const read = reader(form);
  const plan = {
    label: text(form.label, 200), every: read.whole("every", 1, 120), unit: isUnit(form.unit) ? form.unit : "month", every_meter: read.whole("every_meter", 1, 100000), once: form.once === "on", last_on: read.date("last_on"),
    last_meter: read.decimal("last_meter", 1), lead: text(form.lead, 160), active: form.active === "on", checklist: (form.checklist ?? "").split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 40), cost: read.decimal("cost", 2), currency: read.currency,
  };
  if (plan.label.length < 2) read.errors.label = "required";
  if (!plan.every && !plan.every_meter && !read.errors.every) read.errors.every = "required";
  if (plan.once && !plan.every_meter) read.errors.every_meter = "required";
  if (Object.keys(read.errors).length > 0) return fail("invalid", read.errors);
  return run((supabase) => supabase.rpc("asset_plan_save", { p_asset: assetId, p_plan: planId, p: plan }));
}
export async function removePlan(planId: string): Promise<ActionResult> {
  if (!validId(planId)) return fail("invalid");
  return run((supabase) => supabase.rpc("asset_plan_remove", { p_plan: planId }), planId);
}

/** For anybody who sees the register: tells logistics that something no longer works. */
export async function reportBreakdown(formData: FormData): Promise<ActionResult> {
  const form = readForm(formData);
  const errors: Record<string, string> = {};
  if (!validId(form.asset_id)) errors.asset_id = "required";
  if (text(form.description, 2000).length < 5) errors.description = "tooShort";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  return run((supabase) => supabase.rpc("asset_report_breakdown", { p_asset: form.asset_id!, p_description: text(form.description, 2000) }));
}

export async function saveWork(assetId: string, workId: string | null, points: number, formData: FormData): Promise<ActionResult> {
  if (!validId(assetId) || (workId !== null && !validId(workId))) return fail("invalid");
  const form = readForm(formData);
  const read = reader(form);
  const { errors } = read;
  if (!isWorkKind(form.kind)) errors.kind = "required";
  if (!isWorkStatus(form.status)) errors.status = "required";
  if (!isDate(form.on_date)) errors.on_date = "required";
  if (text(form.description, 2000).length < 2) errors.description = "required";
  const checks = Array.from({ length: Math.min(40, Math.max(0, Math.trunc(points) || 0)) }, (_, index) => index).filter((index) => form[`check_${index}`] === "on");
  const parts = Object.keys(form).filter((name) => name.startsWith("part_")).map((name) => ({ id: name.slice(5), quantity: Number(read.decimal(name, 3, "numberInvalid") || 0) })).filter((part) => validId(part.id) && part.quantity > 0);
  const work = {
    kind: form.kind, status: form.status, on_date: form.on_date, description: text(form.description, 2000), plan_id: validId(form.plan_id) ? form.plan_id : "", provider: text(form.provider, 160), cost: read.decimal("cost", 2), currency: read.currency,
    stop_days: read.whole("stop_days", 0, 10000), meter: read.decimal("meter", 1), checks, parts, repaired: form.repaired === "on", already_paid: form.already_paid === "on",
  };
  if (Object.keys(errors).length === 0 && form.status === "done" && checks.length < points && form.anyway !== "on") errors.anyway = "checksMissing";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  return run((supabase) => supabase.rpc("asset_intervention_save", { p_asset: assetId, p_intervention: workId, p: work as never }), assetId);
}
export async function removeWork(workId: string): Promise<ActionResult> {
  if (!validId(workId)) return fail("invalid");
  return run((supabase) => supabase.rpc("asset_intervention_remove", { p_intervention: workId }), workId);
}

export async function saveReading(assetId: string, readingId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(assetId) || (readingId !== null && !validId(readingId))) return fail("invalid");
  const form = readForm(formData);
  const read = reader(form);
  const { errors } = read;
  if (!isDate(form.on_date)) errors.on_date = "required";
  for (const name of ["started_at", "stopped_at"]) if (form[name] && !isTime(form[name].slice(0, 5))) errors[name] = "timeInvalid";
  const reading = {
    on_date: form.on_date, meter: read.decimal("meter", 1, "numberInvalid"), started_at: (form.started_at ?? "").slice(0, 5), stopped_at: (form.stopped_at ?? "").slice(0, 5), usage: one(USAGES, form.usage, "other"), litres: read.decimal("litres", 1, "numberInvalid"),
    litre_price: read.decimal("litre_price", 2), currency: read.currency, oil: one(OIL_LEVELS, form.oil, ""), operator: text(form.operator, 160), checks_done: form.asks_checks === "1" ? form.checks_done === "on" : null, notes: text(form.notes, 1000),
  };
  if (!reading.meter && !errors.meter) errors.meter = "required";
  if (Object.keys(errors).length > 0) return fail("invalid", errors);
  const context = await staffContext();
  if (!context.ok) return context.result;
  // Same day as the reading before: the hours written should agree with the meter.
  if (reading.started_at && reading.stopped_at && form.anyway !== "on") {
    let query = context.supabase.from("asset_readings").select("meter").eq("asset_id", assetId).eq("on_date", reading.on_date!).lte("meter", Number(reading.meter)).order("meter", { ascending: false }).limit(1);
    if (readingId) query = query.neq("id", readingId);
    const { data } = await query;
    if (data?.[0] && hoursDisagree(reading.started_at, reading.stopped_at, Number(reading.meter) - Number(data[0].meter))) return fail("invalid", { anyway: "hoursDisagree" });
  }
  return run((supabase) => supabase.rpc("asset_reading_save", { p_asset: assetId, p_reading: readingId, p: reading as never }));
}
export async function removeReading(readingId: string): Promise<ActionResult> {
  if (!validId(readingId)) return fail("invalid");
  return run((supabase) => supabase.rpc("asset_reading_remove", { p_reading: readingId }), readingId);
}

export async function savePart(partId: string | null, formData: FormData): Promise<ActionResult> {
  if (partId !== null && !validId(partId)) return fail("invalid");
  const form = readForm(formData);
  const read = reader(form);
  const part = {
    name: text(form.name, 160), part_number: text(form.part_number, 120), asset_id: validId(form.asset_id) ? form.asset_id : "", unit: one(PART_UNITS, form.unit, "piece"), quantity: read.decimal("quantity", 3, "numberInvalid"),
    minimum: read.decimal("minimum", 3, "numberInvalid"), price: read.decimal("price", 2), currency: read.currency, supplier: text(form.supplier, 160),
  };
  if (part.name.length < 2) read.errors.name = "required";
  if (!part.quantity && !read.errors.quantity) read.errors.quantity = "required";
  if (partId === null && !validId(form.branch_id)) read.errors.branch_id = "required";
  if (Object.keys(read.errors).length > 0) return fail("invalid", read.errors);
  return run((supabase) => supabase.rpc("asset_part_save", { p_part: partId, p_branch: partId === null ? form.branch_id! : null, p: part }));
}
export async function removePart(partId: string): Promise<ActionResult> {
  if (!validId(partId)) return fail("invalid");
  return run((supabase) => supabase.rpc("asset_part_remove", { p_part: partId }), partId);
}

export interface NeedRef { key: string; source: string; assetId: string | null; branchId: string }
const validNeed = (need: NeedRef) => typeof need.key === "string" && need.key.length <= 200 && isNeedSource(need.source) && (need.assetId === null || validId(need.assetId)) && validId(need.branchId);
/** Corrects a need, and sends it to finance when asked. */
export async function saveNeed(need: NeedRef, formData: FormData): Promise<ActionResult> {
  if (!validNeed(need)) return fail("invalid");
  const form = readForm(formData);
  const read = reader(form);
  const send = form.what === "send";
  const values = {
    need_key: need.key, source: need.source, asset_id: need.assetId ?? "", subject: text(form.subject, 200), amount: read.decimal("amount", 2), currency: read.currency, beneficiary: text(form.beneficiary, 160), due_on: read.date("due_on"), justification: text(form.justification, 540),
  };
  if (values.subject.length < 5) read.errors.subject = "tooShort";
  if (send) {
    if (!(Number(values.amount) > 0)) read.errors.amount ??= "amountInvalid";
    if (values.justification.length < 15) read.errors.justification = "tooShort";
    if (!validId(form.account_id)) read.errors.account_id = "required";
  }
  if (Object.keys(read.errors).length > 0) return fail("invalid", read.errors);
  return run((supabase) =>
    send ? supabase.rpc("asset_need_send", { p_branch: need.branchId, p: values, p_account: form.account_id! }) : supabase.rpc("asset_need_save", { p_branch: need.branchId, p: values }),
  );
}
export async function setNeedAside(need: NeedRef, subject: string, formData: FormData): Promise<ActionResult> {
  if (!validNeed(need)) return fail("invalid");
  const reason = text(readForm(formData).reason, 300);
  if (!reason) return fail("invalid", { reason: "required" });
  return run((supabase) => supabase.rpc("asset_need_set_aside", { p_branch: need.branchId, p: { need_key: need.key, source: need.source, asset_id: need.assetId ?? "", subject: text(subject, 200) }, p_reason: reason }));
}
