"use server";

import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import {
  APPOINTMENT_KINDS,
  ATTENDANCE_STATUSES,
  CALCULATIONS,
  CANDIDATE_STATUSES,
  CATEGORIES,
  COMPONENT_KINDS,
  CONTRACT_KINDS,
  CURRENCIES,
  DOCUMENT_CATEGORIES,
  DOCUMENT_TYPES,
  END_REASONS,
  MAX_FILE_BYTES,
  OBJECTIVE_STATUSES,
  POST_REASONS,
  RECOMMENDATIONS,
  REQUIREMENT_SCOPES,
  storedFileName,
  TRAINING_KINDS,
  TRAINING_STATUSES,
  VACANCY_STATUSES,
} from "./model";

const BUCKET = "hr-documents";
const validId = (id: string) => UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? "tooShort" : "required").max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const optionalOption = <T extends string>(values: readonly T[]) => z.union([option(values), z.literal("")]).default("").transform((value) => (value || null) as T | null);
const decimal = (max: number) => z.string().trim().default("").transform((value) => (value === "" ? null : Number(value.replace(/\s/g, "").replace(",", ".")))).pipe(z.number("amountInvalid").min(0, "amountInvalid").max(max, "amountInvalid").nullable());
const signed = z.string().trim().default("0").transform((value) => Number(value.replace(/\s/g, "").replace(",", ".") || "0")).pipe(z.number("amountInvalid").min(-366, "amountInvalid").max(366, "amountInvalid"));
const whole = (min: number, max: number) => z.coerce.number("amountInvalid").int("amountInvalid").min(min, "amountInvalid").max(max, "amountInvalid");
// A member link chosen from the HR search: "personId:profileId" (the login part may be empty); "none" removes the link.
const link = z.string().default("").refine((value) => value === "" || value === "none" || /^[0-9a-f-]{36}:([0-9a-f-]{36})?$/.test(value), "optionInvalid");
function splitLink(value: string): { person_id?: string | null; profile_id?: string | null } {
  if (value === "") return {};
  if (value === "none") return { person_id: null, profile_id: null };
  const [person, profile] = value.split(":");
  return validId(person) && (!profile || validId(profile)) ? { person_id: person, profile_id: profile || null } : {};
}
const checked = z.union([z.boolean(), z.string()]).default("").transform((value) => value === true || value === "on" || value === "true");
const phone = z.string().trim().max(40, "tooLong").default("").pipe(z.string().regex(/^(\+?[0-9][0-9 ().-]{5,38})?$/, "phoneInvalid")).transform((value) => value || null);
const email = z.string().trim().max(200, "tooLong").default("").pipe(z.union([z.literal(""), z.email("emailInvalid")])).transform((value) => value.toLowerCase() || null);

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
type Run = { error: { code?: string; message?: string } | null; data?: unknown };
async function write<S extends z.ZodType>(schema: S | null, formData: FormData | null, run: (context: Context, values: z.infer<S>) => PromiseLike<Run>): Promise<ActionResult> {
  const parsed = schema && formData ? schema.safeParse(readForm(formData)) : null;
  if (parsed && !parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error, data } = await run(context, (parsed?.data ?? {}) as z.infer<S>);
  if (error) return failure(error);
  if (data === null) return fail("notAllowed");
  const id = data && typeof data === "object" && "id" in data && typeof data.id === "string" ? data.id : typeof data === "string" ? data : "ok";
  refresh();
  return { ok: true, id };
}
const done = (result: Run): Run => (result.error ? result : { error: null, data: "ok" });
const refused = (message: string): Run => ({ error: { code: "23514", message } });

// Settings ------------------------------------------------------------------------------------

export async function setUpHr(): Promise<ActionResult> {
  return write(null, null, (context) => context.supabase.rpc("hr_setup", { p_organization_id: context.organizationId }).then(done));
}
const settingsSchema = z.object({ contract_alert_days: whole(7, 365), work_saturday: checked });
export async function saveHrSettings(formData: FormData): Promise<ActionResult> {
  return write(settingsSchema, formData, (context, values) =>
    context.supabase.rpc("hr_save_settings", { p_organization_id: context.organizationId, p_contract_alert_days: values.contract_alert_days, p_work_saturday: values.work_saturday }).then(done),
  );
}
const payrollSwitchSchema = z.object({ enabled: checked, checked_by: text(160), checked_on: optionalDate, note: text(2000) });
export async function setPayroll(formData: FormData): Promise<ActionResult> {
  return write(payrollSwitchSchema, formData, (context, values) =>
    context.supabase.rpc("hr_set_payroll", { p_organization_id: context.organizationId, p_enabled: values.enabled, p_checked_by: values.checked_by, p_checked_on: values.checked_on, p_note: values.note }).then(done),
  );
}
const holidaySchema = z.object({ on_date: date, name: required(120, 2) });
export async function addHoliday(formData: FormData): Promise<ActionResult> {
  return write(holidaySchema, formData, (context, values) => context.supabase.from("hr_holidays").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
export async function removeHoliday(holidayId: string): Promise<ActionResult> {
  if (!validId(holidayId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("hr_holidays").delete().eq("id", holidayId).select("id").maybeSingle());
}

// Structure -----------------------------------------------------------------------------------

const departmentSchema = z.object({ name: required(120, 2), branch_id: optionalUuid, parent_id: optionalUuid, ministry_id: optionalUuid, description: text(2000) });
export async function saveDepartment(departmentId: string | null, formData: FormData): Promise<ActionResult> {
  if (departmentId !== null && !validId(departmentId)) return fail("invalid");
  return write(departmentSchema, formData, (context, values) =>
    departmentId
      ? context.supabase.from("hr_departments").update(values).eq("id", departmentId).select("id").maybeSingle()
      : context.supabase.from("hr_departments").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
const positionSchema = z.object({
  title: required(120, 2),
  department_id: uuid,
  reports_to_position_id: optionalUuid,
  job_description: text(6000),
  is_leadership: checked,
  headcount: whole(1, 500),
});
export async function savePosition(positionId: string | null, formData: FormData): Promise<ActionResult> {
  if (positionId !== null && !validId(positionId)) return fail("invalid");
  return write(positionSchema, formData, (context, values) =>
    positionId
      ? context.supabase.from("hr_positions").update(values).eq("id", positionId).select("id").maybeSingle()
      : context.supabase.from("hr_positions").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
export async function setPositionActive(positionId: string, active: boolean): Promise<ActionResult> {
  if (!validId(positionId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("hr_positions").update({ active }).eq("id", positionId).select("id").maybeSingle());
}

// Staff files ---------------------------------------------------------------------------------

const employeeSchema = z.object({
  first_name: required(80),
  last_name: required(80),
  other_names: text(120),
  phone,
  email,
  address: text(300),
  branch_id: uuid,
  position_id: optionalUuid,
  supervisor_employee_id: optionalUuid,
  category: option(CATEGORIES),
  start_date: date,
  probation: checked,
  link,
});
export async function registerEmployee(formData: FormData): Promise<ActionResult> {
  return write(employeeSchema, formData, async (context, { probation, position_id, link: chosen, ...values }) => {
    let department_id: string | null = null;
    if (position_id) {
      const { data } = await context.supabase.from("hr_positions").select("department_id").eq("id", position_id).maybeSingle();
      department_id = data?.department_id ?? null;
    }
    return context.supabase
      .from("hr_employees")
      .insert({ organization_id: context.organizationId, ...values, ...splitLink(chosen), position_id, department_id, status: probation ? "probation" : "active" })
      .select("id")
      .maybeSingle();
  });
}
const detailsSchema = z.object({
  first_name: required(80),
  last_name: required(80),
  other_names: text(120),
  phone,
  email,
  address: text(300),
  category: option(CATEGORIES),
  status: option(["active", "probation", "suspended"] as const),
  link,
});
export async function saveEmployeeDetails(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(detailsSchema, formData, (context, { link: chosen, ...values }) => context.supabase.from("hr_employees").update({ ...values, ...splitLink(chosen) }).eq("id", employeeId).select("id").maybeSingle());
}
const postSchema = z.object({ position_id: optionalUuid, branch_id: uuid, supervisor_employee_id: optionalUuid, from_date: date, reason: option(POST_REASONS), note: text(500) });
export async function changePost(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(postSchema, formData, (context, values) =>
    context.supabase
      .rpc("hr_change_post", { p_employee: employeeId, p_position: values.position_id, p_branch: values.branch_id, p_supervisor: values.supervisor_employee_id, p_from: values.from_date, p_reason: values.reason, p_note: values.note })
      .then(done),
  );
}
const departureSchema = z.object({ end_date: date, reason: option(END_REASONS), note: text(500) });
export async function recordDeparture(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(departureSchema, formData, (context, values) =>
    context.supabase.rpc("hr_record_departure", { p_employee: employeeId, p_end_date: values.end_date, p_reason: values.reason, p_note: values.note }).then(done),
  );
}
const contactSchema = z.object({ name: required(160, 2), relationship: text(60), phone: z.string().trim().min(5, "phoneInvalid").max(40, "tooLong"), priority: whole(1, 5) });
export async function addEmergencyContact(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(contactSchema, formData, (context, values) => context.supabase.from("hr_emergency_contacts").insert({ organization_id: context.organizationId, employee_id: employeeId, ...values }).select("id").maybeSingle());
}
export async function removeEmergencyContact(contactId: string): Promise<ActionResult> {
  if (!validId(contactId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("hr_emergency_contacts").delete().eq("id", contactId).select("id").maybeSingle());
}

// Recruitment and appointments ------------------------------------------------------------------

const vacancySchema = z.object({
  title: required(160, 3),
  position_id: uuid,
  branch_id: uuid,
  description: text(4000),
  requirements: text(4000),
  openings: whole(1, 100),
  closes_on: optionalDate,
  status: option(VACANCY_STATUSES),
});
export async function saveVacancy(vacancyId: string | null, formData: FormData): Promise<ActionResult> {
  if (vacancyId !== null && !validId(vacancyId)) return fail("invalid");
  return write(vacancySchema, formData, (context, values) =>
    vacancyId
      ? context.supabase.from("hr_vacancies").update(values).eq("id", vacancyId).select("id").maybeSingle()
      : context.supabase.from("hr_vacancies").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
const candidateSchema = z.object({ full_name: required(160, 2), phone, email, source: text(120), applied_on: date, notes: text(3000) });
export async function addCandidate(vacancyId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(vacancyId)) return fail("invalid");
  return write(candidateSchema, formData, (context, values) => context.supabase.from("hr_candidates").insert({ organization_id: context.organizationId, vacancy_id: vacancyId, ...values }).select("id").maybeSingle());
}
const candidateStatusSchema = z.object({ status: option(CANDIDATE_STATUSES.filter((status) => status !== "appointed") as unknown as readonly string[]) });
export async function setCandidateStatus(candidateId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(candidateId)) return fail("invalid");
  return write(candidateStatusSchema, formData, (context, values) => context.supabase.from("hr_candidates").update({ status: values.status }).eq("id", candidateId).select("id").maybeSingle());
}
const interviewSchema = z.object({ scheduled_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "dateInvalid"), place: text(200), panel: text(500) });
export async function scheduleInterview(candidateId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(candidateId)) return fail("invalid");
  return write(interviewSchema, formData, async (context, values) => {
    const result = await context.supabase.from("hr_interviews").insert({ organization_id: context.organizationId, candidate_id: candidateId, ...values, scheduled_at: new Date(`${values.scheduled_at}:00Z`).toISOString() }).select("id").maybeSingle();
    if (!result.error) await context.supabase.from("hr_candidates").update({ status: "interview" }).eq("id", candidateId).in("status", ["applied", "shortlisted"]);
    return result;
  });
}
const evaluationSchema = z.object({ score: whole(1, 5), recommendation: option(RECOMMENDATIONS), notes: text(3000), evaluated_by: text(160) });
export async function evaluateInterview(interviewId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(interviewId)) return fail("invalid");
  return write(evaluationSchema, formData, (context, values) => context.supabase.from("hr_interviews").update({ ...values, status: "done" }).eq("id", interviewId).select("id").maybeSingle());
}
const appointmentSchema = z.object({
  kind: option(APPOINTMENT_KINDS),
  candidate_id: optionalUuid,
  employee_id: optionalUuid,
  position_id: uuid,
  branch_id: uuid,
  supervisor_employee_id: optionalUuid,
  category: optionalOption(CATEGORIES),
  starts_on: date,
  justification: required(2000, 10),
});
export async function proposeAppointment(formData: FormData): Promise<ActionResult> {
  return write(appointmentSchema, formData, (context, values) => {
    if ((values.kind === "hire") !== Boolean(values.candidate_id)) return Promise.resolve(refused("hire needs a candidate"));
    return context.supabase.from("hr_appointments").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle();
  });
}
const appointmentDecisionSchema = z.object({ decision: option(["approved", "returned"] as const), note: text(1000) });
export async function decideAppointment(appointmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(appointmentId)) return fail("invalid");
  if (formData.get("decision") === "returned" && !String(formData.get("note") ?? "").trim()) return fail("invalid", { note: "required" });
  return write(appointmentDecisionSchema, formData, (context, values) => context.supabase.rpc("hr_decide_appointment", { p_appointment: appointmentId, p_decision: values.decision, p_note: values.note }).then(done));
}
export async function cancelAppointment(appointmentId: string): Promise<ActionResult> {
  if (!validId(appointmentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("hr_cancel_appointment", { p_appointment: appointmentId }).then(done));
}

// Contracts and documents -----------------------------------------------------------------------

const contractSchema = z.object({
  reference: required(60, 2),
  kind: option(CONTRACT_KINDS),
  starts_on: date,
  ends_on: optionalDate,
  probation_ends_on: optionalDate,
  hours_per_week: decimal(80),
  notice_days: z.string().trim().default("").transform((value) => (value === "" ? null : Number(value))).pipe(z.number("amountInvalid").int().min(0).max(365).nullable()),
  signed_on: optionalDate,
  status: option(["draft", "active"] as const),
  notes: text(2000),
});
export async function addContract(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(contractSchema, formData, (context, values) => context.supabase.from("hr_contracts").insert({ organization_id: context.organizationId, employee_id: employeeId, ...values }).select("id").maybeSingle());
}
export async function activateContract(contractId: string): Promise<ActionResult> {
  if (!validId(contractId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("hr_contracts").update({ status: "active" }).eq("id", contractId).eq("status", "draft").select("id").maybeSingle());
}
const endContractSchema = z.object({ status: option(["ended", "terminated"] as const), ends_on: date });
export async function endContract(contractId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(contractId)) return fail("invalid");
  return write(endContractSchema, formData, (context, values) => context.supabase.from("hr_contracts").update(values).eq("id", contractId).eq("status", "active").select("id").maybeSingle());
}
const renewSchema = z.object({ reference: required(60, 2), ends_on: optionalDate, notes: text(2000) });
export async function renewContract(contractId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(contractId)) return fail("invalid");
  return write(renewSchema, formData, (context, values) => context.supabase.rpc("hr_renew_contract", { p_contract: contractId, p_reference: values.reference, p_ends_on: values.ends_on, p_notes: values.notes }));
}

const documentSchema = z.object({
  category: option(DOCUMENT_CATEGORIES),
  title: required(160, 2),
  contract_id: optionalUuid,
  expires_on: optionalDate,
  visible_to_employee: checked,
  file: z.instanceof(File, { message: "fileMissing" }).refine((file) => file.size > 0, "fileMissing").refine((file) => file.size <= MAX_FILE_BYTES, "fileTooLarge").refine((file) => file.type in DOCUMENT_TYPES, "fileType"),
});
/**
 * Files a document: the database first records it and fixes its private path, then the file is
 * stored under the signed-in user's own rights; if storing fails, the record is removed again.
 */
export async function uploadDocument(owner: { employeeId?: string; candidateId?: string }, formData: FormData): Promise<ActionResult> {
  if ((owner.employeeId && !validId(owner.employeeId)) || (owner.candidateId && !validId(owner.candidateId)) || Boolean(owner.employeeId) === Boolean(owner.candidateId)) return fail("invalid");
  const parsed = documentSchema.safeParse({ ...readForm(formData), file: formData.get("file") });
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { file, ...values } = parsed.data;
  const { data: row, error } = await context.supabase
    .from("hr_documents")
    .insert({
      organization_id: context.organizationId,
      employee_id: owner.employeeId ?? null,
      candidate_id: owner.candidateId ?? null,
      ...values,
      visible_to_employee: values.category === "medical" ? false : values.visible_to_employee,
      file_name: storedFileName(file.name, file.type),
      mime_type: file.type,
      size_bytes: file.size,
    })
    .select("id, storage_path, category")
    .maybeSingle();
  if (error) return failure(error);
  if (!row) return fail("notAllowed");
  const upload = await context.supabase.storage.from(BUCKET).upload(row.storage_path, file, { contentType: file.type, upsert: false });
  if (upload.error) {
    console.error("[hr] upload", upload.error.message);
    await context.supabase.from("hr_documents").delete().eq("id", row.id);
    return fail(/row-level security|not authorized|403/i.test(upload.error.message) ? "notAllowed" : "failed");
  }
  if (row.category === "photo" && owner.employeeId) await context.supabase.from("hr_employees").update({ photo_document_id: row.id }).eq("id", owner.employeeId);
  refresh();
  return { ok: true, id: row.id };
}
/** A short-lived link to a stored file, given only if the database lets the caller read it. */
export async function openDocument(documentId: string): Promise<{ ok: true; url: string } | { ok: false }> {
  if (!validId(documentId)) return { ok: false };
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  const { data: row } = await context.supabase.from("hr_documents").select("storage_path").eq("id", documentId).maybeSingle();
  if (!row) return { ok: false };
  const { data, error } = await context.supabase.storage.from(BUCKET).createSignedUrl(row.storage_path, 120);
  return error || !data ? { ok: false } : { ok: true, url: data.signedUrl };
}
export async function removeDocument(documentId: string): Promise<ActionResult> {
  if (!validId(documentId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: row } = await context.supabase.from("hr_documents").select("storage_path").eq("id", documentId).maybeSingle();
  if (!row) return fail("notAllowed");
  const removed = await context.supabase.storage.from(BUCKET).remove([row.storage_path]);
  if (removed.error) return fail("failed");
  await context.supabase.from("hr_employees").update({ photo_document_id: null }).eq("photo_document_id", documentId);
  const { error } = await context.supabase.from("hr_documents").delete().eq("id", documentId);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: documentId };
}

// Leave and attendance --------------------------------------------------------------------------

const leaveTypeSchema = z.object({ name: required(80, 2), annual_days: decimal(366), max_carry_over: decimal(366), paid: checked, requires_document: checked, active: checked });
export async function saveLeaveType(typeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(typeId)) return fail("invalid");
  return write(leaveTypeSchema, formData, (context, values) => context.supabase.from("hr_leave_types").update(values).eq("id", typeId).select("id").maybeSingle());
}
const balanceSchema = z.object({ employee_id: uuid, leave_type_id: uuid, year: whole(2020, 2100), entitled_days: decimal(366), carried_days: decimal(366), adjustment_days: signed, note: text(500) });
export async function saveBalance(formData: FormData): Promise<ActionResult> {
  return write(balanceSchema, formData, (context, values) =>
    context.supabase
      .from("hr_leave_balances")
      .upsert({ organization_id: context.organizationId, ...values, entitled_days: values.entitled_days ?? 0, carried_days: values.carried_days ?? 0 }, { onConflict: "employee_id,leave_type_id,year" })
      .select("id")
      .maybeSingle(),
  );
}
const leaveSchema = z.object({ employee_id: uuid, leave_type_id: uuid, starts_on: date, ends_on: date, reason: text(500) });
export async function requestLeave(formData: FormData): Promise<ActionResult> {
  return write(leaveSchema, formData, (context, values) => {
    if (values.ends_on < values.starts_on) return Promise.resolve(refused("dates"));
    return context.supabase.from("hr_leave_requests").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle();
  });
}
const leaveDecisionSchema = z.object({ decision: option(["approve", "reject"] as const), note: text(500) });
export async function decideLeave(requestId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  if (formData.get("decision") === "reject" && !String(formData.get("note") ?? "").trim()) return fail("invalid", { note: "required" });
  return write(leaveDecisionSchema, formData, (context, values) => context.supabase.rpc("hr_decide_leave", { p_request: requestId, p_decision: values.decision, p_note: values.note }));
}
export async function cancelLeave(requestId: string): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("hr_cancel_leave", { p_request: requestId }).then(done));
}
const attendanceSchema = z.object({
  employee_id: uuid,
  work_date: date,
  status: option(ATTENDANCE_STATUSES),
  check_in: z.string().trim().default("").pipe(z.string().regex(/^(\d{2}:\d{2})?$/, "timeInvalid")).transform((value) => value || null),
  check_out: z.string().trim().default("").pipe(z.string().regex(/^(\d{2}:\d{2})?$/, "timeInvalid")).transform((value) => value || null),
  note: text(300),
});
export async function recordAttendance(formData: FormData): Promise<ActionResult> {
  return write(attendanceSchema, formData, (context, values) =>
    context.supabase.from("hr_attendance").upsert({ organization_id: context.organizationId, ...values }, { onConflict: "employee_id,work_date" }).select("id").maybeSingle(),
  );
}
export async function checkIn(remote: boolean): Promise<ActionResult> {
  return write(null, null, (context) => context.supabase.rpc("hr_check_in", { p_remote: remote }).then(done));
}
export async function checkOut(): Promise<ActionResult> {
  return write(null, null, (context) => context.supabase.rpc("hr_check_out").then(done));
}

// Performance -----------------------------------------------------------------------------------

const cycleSchema = z.object({ name: required(120, 3), starts_on: date, ends_on: date });
export async function addCycle(formData: FormData): Promise<ActionResult> {
  return write(cycleSchema, formData, (context, values) => context.supabase.from("hr_review_cycles").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle());
}
export async function setCycle(cycleId: string, action: "open" | "close"): Promise<ActionResult> {
  if (!validId(cycleId)) return fail("invalid");
  return write(null, null, (context) => (action === "open" ? context.supabase.rpc("hr_open_cycle", { p_cycle: cycleId }).then(done) : context.supabase.rpc("hr_close_cycle", { p_cycle: cycleId }).then(done)));
}
const objectiveSchema = z.object({ title: required(200, 3), measure: text(500), weight: z.string().trim().default("").transform((value) => (value === "" ? null : Number(value))).pipe(z.number().int().min(1).max(100).nullable()), due_on: optionalDate, cycle_id: optionalUuid });
export async function addObjective(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(objectiveSchema, formData, (context, values) => context.supabase.from("hr_objectives").insert({ organization_id: context.organizationId, employee_id: employeeId, ...values }).select("id").maybeSingle());
}
const objectiveStatusSchema = z.object({ status: option(OBJECTIVE_STATUSES) });
export async function setObjectiveStatus(objectiveId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(objectiveId)) return fail("invalid");
  return write(objectiveStatusSchema, formData, (context, values) => context.supabase.from("hr_objectives").update(values).eq("id", objectiveId).select("id").maybeSingle());
}
const selfSchema = z.object({ text: required(4000, 10) });
export async function writeSelfAssessment(reviewId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(reviewId)) return fail("invalid");
  return write(selfSchema, formData, (context, values) => context.supabase.rpc("hr_review_self", { p_review: reviewId, p_text: values.text }).then(done));
}
const managerSchema = z.object({ assessment: required(4000, 10), rating: whole(1, 5), strengths: text(2000), improvements: text(2000), plan: text(3000), promotion: checked });
export async function writeManagerReview(reviewId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(reviewId)) return fail("invalid");
  return write(managerSchema, formData, (context, values) =>
    context.supabase
      .rpc("hr_review_manager", { p_review: reviewId, p_assessment: values.assessment, p_rating: values.rating, p_strengths: values.strengths, p_improvements: values.improvements, p_plan: values.plan, p_promotion: values.promotion })
      .then(done),
  );
}
const ackSchema = z.object({ comment: text(2000) });
export async function acknowledgeReview(reviewId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(reviewId)) return fail("invalid");
  return write(ackSchema, formData, (context, values) => context.supabase.rpc("hr_review_acknowledge", { p_review: reviewId, p_comment: values.comment }).then(done));
}

// Training ---------------------------------------------------------------------------------------

const requirementSchema = z.object({
  title: required(160, 3),
  kind: option(["mandatory", "leadership", "professional", "certification"] as const),
  applies_to: option(REQUIREMENT_SCOPES),
  category: optionalOption(CATEGORIES),
  position_id: optionalUuid,
  programme_id: optionalUuid,
  course_id: optionalUuid,
  renew_months: z.string().trim().default("").transform((value) => (value === "" ? null : Number(value))).pipe(z.number().int().min(1).max(120).nullable()),
});
export async function addRequirement(formData: FormData): Promise<ActionResult> {
  return write(requirementSchema, formData, (context, values) =>
    context.supabase
      .from("hr_training_requirements")
      .insert({ organization_id: context.organizationId, ...values, category: values.applies_to === "category" ? values.category : null, position_id: values.applies_to === "position" ? values.position_id : null })
      .select("id")
      .maybeSingle(),
  );
}
const trainingSchema = z.object({
  title: required(160, 3),
  kind: option(TRAINING_KINDS),
  requirement_id: optionalUuid,
  programme_id: optionalUuid,
  course_id: optionalUuid,
  provider: text(160),
  starts_on: optionalDate,
  completed_on: optionalDate,
  expires_on: optionalDate,
  status: option(TRAINING_STATUSES),
  note: text(1000),
});
export async function addTraining(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(trainingSchema, formData, (context, values) => {
    if ((values.status === "completed") !== Boolean(values.completed_on)) return Promise.resolve(refused("completion date"));
    return context.supabase.from("hr_training").insert({ organization_id: context.organizationId, employee_id: employeeId, ...values }).select("id").maybeSingle();
  });
}
const trainingDoneSchema = z.object({ completed_on: date, expires_on: optionalDate });
export async function completeTraining(trainingId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(trainingId)) return fail("invalid");
  return write(trainingDoneSchema, formData, (context, values) => context.supabase.from("hr_training").update({ ...values, status: "completed" }).eq("id", trainingId).select("id").maybeSingle());
}

// Payroll ----------------------------------------------------------------------------------------

const componentSchema = z.object({ code: z.string().trim().regex(/^[a-z][a-z0-9_]{1,29}$/, "codeInvalid"), name: required(80, 2), kind: option(COMPONENT_KINDS), calculation: option(CALCULATIONS), default_value: decimal(100_000_000), applies_to_all: checked, note: text(500) });
export async function addComponent(formData: FormData): Promise<ActionResult> {
  return write(componentSchema, formData, (context, values) => {
    if (values.kind === "allowance" && values.calculation === "percent_of_gross") return Promise.resolve(refused("allowance on gross"));
    if (values.calculation !== "fixed" && (values.default_value ?? 0) > 100) return Promise.resolve(refused("percent"));
    return context.supabase.from("hr_pay_components").insert({ organization_id: context.organizationId, ...values, default_value: values.default_value ?? 0 }).select("id").maybeSingle();
  });
}
export async function setComponentActive(componentId: string, active: boolean): Promise<ActionResult> {
  if (!validId(componentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("hr_pay_components").update({ active }).eq("id", componentId).select("id").maybeSingle());
}
const salarySchema = z.object({ grade: text(40), base_amount: decimal(100_000_000).pipe(z.number("amountInvalid")), currency: option(CURRENCIES), effective_from: date, reason: text(300) });
export async function addSalary(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(salarySchema, formData, (context, values) => context.supabase.from("hr_salaries").insert({ organization_id: context.organizationId, employee_id: employeeId, ...values }).select("id").maybeSingle());
}
const overrideSchema = z.object({ component_id: uuid, value: decimal(100_000_000).pipe(z.number("amountInvalid")), from_date: date, to_date: optionalDate });
export async function addEmployeeComponent(employeeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(employeeId)) return fail("invalid");
  return write(overrideSchema, formData, (context, values) => context.supabase.from("hr_employee_components").insert({ organization_id: context.organizationId, employee_id: employeeId, ...values }).select("id").maybeSingle());
}
const periodSchema = z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "dateInvalid") });
export async function prepareRun(formData: FormData): Promise<ActionResult> {
  return write(periodSchema, formData, (context, values) => context.supabase.rpc("hr_prepare_run", { p_organization_id: context.organizationId, p_period: values.period }));
}
const runActionSchema = z.object({ note: text(1000) });
export async function runAction(runId: string, action: "submit" | "approve" | "return" | "send" | "cancel", formData: FormData): Promise<ActionResult> {
  if (!validId(runId) || !["submit", "approve", "return", "send", "cancel"].includes(action)) return fail("invalid");
  if (action === "return" && !String(formData.get("note") ?? "").trim()) return fail("invalid", { note: "required" });
  return write(runActionSchema, formData, (context, values) => context.supabase.rpc("hr_run_action", { p_run: runId, p_action: action, p_note: values.note }).then(done));
}
