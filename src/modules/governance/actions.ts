"use server";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import * as z from "zod";
import { isLocale } from "@/i18n/config";
import { localizePath } from "@/lib/routing";
import { churchForHost } from "@/lib/tenant/host";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { emailInvitation } from "@/modules/comms/invitation-email";
import { fail, readForm, staffContext, type Failure } from "@/modules/members/context";
import { hashInvitationToken, newInvitationToken } from "@/modules/portal/tokens";
import { requestOrigin } from "@/modules/website/site-files";
import { ACCESS_LEVELS, ATTENDANCE, DOC_FILE_TYPES, DOC_KINDS, DOC_MAX_BYTES, DP_CHANNELS, DP_KINDS, DP_NEEDS_DETAILS, INVITEE_ROLES, MEETING_BODIES, OUTCOMES } from "./model";
import { zonedInstant } from "@/modules/operations/model";

const validId = (id: unknown): id is string => typeof id === "string" && UUID_SCHEMA.safeParse(id).success;
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const optionalText = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");

/** Database refusals of this division: P0001 is a rule of the request's circuit (identity first, closed request…). */
function failure(error: { code?: string; message?: string }): Failure {
  console.error("[governance]", error.code, error.message);
  if (error.code === "42501" || error.code === "PGRST301") return fail("notAllowed");
  if (error.code === "23505") return fail("duplicate");
  if (["P0001", "22023", "23514", "23503"].includes(error.code ?? "")) return fail("refused");
  return fail("failed");
}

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

// Roles and access ----------------------------------------------------------------------------------

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().max(254, "tooLong").email("emailInvalid"),
  role_id: z.string().refine(validId, "required"),
  scope: z.string().refine((value) => value === "organization" || validId(value), "optionInvalid"),
});
export type RoleInviteResult = { ok: true; link: string; email: string; emailed: boolean | null } | Failure;

/**
 * Invites someone by e-mail to a staff role, church-wide or for one local
 * church. Whether the inviter may hand out that role there is decided by the
 * database (nobody gives away more than they hold). The link is shown once.
 */
export async function inviteToRole(locale: string, formData: FormData): Promise<RoleInviteResult> {
  const parsed = inviteSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  if (!church) return fail("signedOut");
  const branch = parsed.data.scope === "organization" ? null : parsed.data.scope;
  const token = newInvitationToken();
  const created = await context.supabase.from("invitations").insert({
    organization_id: context.organizationId,
    email: parsed.data.email,
    role_id: parsed.data.role_id,
    scope_type: branch ? "branch" : "organization",
    branch_id: branch,
    token_hash: hashInvitationToken(token),
    invited_by: context.userId,
  });
  if (created.error) return failure(created.error);
  const path = localizePath(isLocale(locale) ? locale : church.defaultLocale, `/invitation/${token}`);
  const link = `${requestOrigin(church, host)}${path}`;
  const emailed = formData.get("by_email") === "on" ? await emailInvitation(context.supabase, "staff", token, link) : null;
  refresh();
  return { ok: true, link, email: parsed.data.email, emailed };
}

/** Ends a role assignment. The database keeps it in the history and refuses it for one's own roles. */
export async function revokeRole(assignmentId: string): Promise<ActionResult> {
  if (!validId(assignmentId)) return fail("invalid");
  return write(null, null, async (context) => {
    const result = await context.supabase
      .from("role_assignments")
      .update({ revoked_at: new Date().toISOString(), revoked_by: context.userId })
      .eq("id", assignmentId)
      .eq("organization_id", context.organizationId)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (result.error) return result;
    return result.data ? { error: null, data: result.data.id } : { error: { code: "42501" } };
  });
}

/** Withdraws an open invitation: its link stops working. */
export async function revokeRoleInvitation(invitationId: string): Promise<ActionResult> {
  if (!validId(invitationId)) return fail("invalid");
  return write(null, null, async (context) => {
    const result = await context.supabase
      .from("invitations")
      .update({ status: "revoked" })
      .eq("id", invitationId)
      .eq("organization_id", context.organizationId)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (result.error) return result;
    return result.data ? { error: null, data: result.data.id } : { error: { code: "42501" } };
  });
}

// Data-protection requests: the officer -------------------------------------------------------------

const recordSchema = z
  .object({
    person_id: optionalUuid,
    requester_name: z.string().trim().min(2, "tooShort").max(160, "tooLong"),
    contact: optionalText(200),
    kind: option(DP_KINDS),
    details: optionalText(4000),
    channel: option(DP_CHANNELS),
    received_on: isoDate,
  })
  .refine((values) => !DP_NEEDS_DETAILS.includes(values.kind) || (values.details ?? "").length >= 5, { path: ["details"], message: "required" });

export async function recordRequest(formData: FormData): Promise<ActionResult> {
  return write(recordSchema, formData, (context, values) =>
    context.supabase.rpc("gov_dp_record", {
      p_organization_id: context.organizationId, p_person: values.person_id, p_requester_name: values.requester_name, p_contact: values.contact,
      p_kind: values.kind, p_details: values.details, p_channel: values.channel, p_received_on: values.received_on,
    }),
  );
}

const ACTS = ["review", "identity", "wait", "resume", "note", "complete", "refuse", "withdraw"] as const;
const actSchema = z.object({ note: optionalText(4000) });
/** Moves a request on; the database checks the order (identity before an answer, nothing on a closed request). */
export async function actOnRequest(requestId: string, act: (typeof ACTS)[number], formData: FormData): Promise<ActionResult> {
  if (!validId(requestId) || !(ACTS as readonly string[]).includes(act)) return fail("invalid");
  const needsNote = ["identity", "wait", "note", "complete", "refuse"].includes(act);
  const schema = needsNote ? actSchema.refine((values) => (values.note ?? "").length >= (act === "identity" ? 3 : 1), { path: ["note"], message: "required" }) : actSchema;
  return write(schema, formData, (context, values) =>
    context.supabase.rpc("gov_dp_act", { p_request: requestId, p_action: act, p_note: values.note }).then((result) => (result.error ? result : { error: null, data: requestId })),
  );
}

export type ExportResult = { ok: true; json: string; filename: string } | Failure;
/** The copy of a person's data for an access request whose identity is checked. Logged by the database. */
export async function exportPersonData(requestId: string): Promise<ExportResult> {
  if (!validId(requestId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("gov_dp_export", { p_request: requestId });
  if (error) return failure(error);
  const number = typeof data === "object" && data && "request" in data ? String((data as { request: unknown }).request) : "export";
  refresh();
  return { ok: true, json: JSON.stringify(data, null, 2), filename: `${number}.json` };
}

// Data-protection requests: the member ---------------------------------------------------------------

const submitSchema = z
  .object({ kind: option(DP_KINDS), details: optionalText(4000) })
  .refine((values) => !DP_NEEDS_DETAILS.includes(values.kind) || (values.details ?? "").length >= 5, { path: ["details"], message: "required" });

export async function submitMyRequest(formData: FormData): Promise<ActionResult> {
  return write(submitSchema, formData, (context, values) =>
    context.supabase.rpc("gov_dp_submit", { p_organization_id: context.organizationId, p_kind: values.kind, p_details: values.details }),
  );
}

export async function withdrawMyRequest(requestId: string): Promise<ActionResult> {
  if (!validId(requestId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("gov_dp_withdraw", { p_request: requestId }).then((result) => (result.error ? result : { error: null, data: requestId })));
}

// Governance documents ------------------------------------------------------------------------------

const BUCKET = "governance-documents";
const optionalDate = z.string().trim().default("").refine((value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value), "dateInvalid").transform((value) => value || null);
const required = (max: number, min = 2) => z.string().trim().min(min, min > 1 ? "tooShort" : "required").max(max, "tooLong");

const docSchema = z.object({
  title: required(200),
  description: optionalText(2000),
  access_level: option(ACCESS_LEVELS),
  effective_on: optionalDate,
  review_on: optionalDate,
  expires_on: optionalDate,
  owner_name: optionalText(120),
});
const newDocSchema = docSchema.extend({ kind: option(DOC_KINDS), branch_id: optionalUuid });

export async function createDocument(formData: FormData): Promise<ActionResult> {
  return write(newDocSchema, formData, (context, v) =>
    context.supabase.rpc("gov_doc_create", {
      p_organization_id: context.organizationId, p_branch_id: v.branch_id, p_kind: v.kind, p_title: v.title, p_description: v.description,
      p_access_level: v.access_level, p_effective_on: v.effective_on, p_review_on: v.review_on, p_expires_on: v.expires_on, p_owner_name: v.owner_name,
    }),
  );
}

export async function updateDocument(documentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(documentId)) return fail("invalid");
  return write(docSchema, formData, (context, v) =>
    context.supabase.rpc("gov_doc_update", {
      p_document: documentId, p_title: v.title, p_description: v.description, p_access_level: v.access_level,
      p_effective_on: v.effective_on, p_review_on: v.review_on, p_expires_on: v.expires_on, p_owner_name: v.owner_name,
    }).then((result) => (result.error ? result : { error: null, data: documentId })),
  );
}

export async function setDocumentReaders(documentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(documentId)) return fail("invalid");
  const profiles = formData.getAll("reader").filter((value): value is string => typeof value === "string" && validId(value));
  return write(null, null, (context) =>
    context.supabase.rpc("gov_doc_readers_set", { p_document: documentId, p_profiles: profiles }).then((result) => (result.error ? result : { error: null, data: documentId })),
  );
}

/** A new draft version: text, a file, or both. The file is put at the path the database gives, or the draft is dropped. */
export async function addDocumentVersion(documentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(documentId)) return fail("invalid");
  const values = readForm(formData);
  const note = (values.note ?? "").trim().slice(0, 1000) || null;
  const body = (values.body ?? "").trim() || null;
  const raw = formData.get("file");
  const file = raw instanceof File && raw.size > 0 ? raw : null;
  if (!body && !file) return fail("invalid", { body: "required" });
  if (body && body.length > 200000) return fail("invalid", { body: "tooLong" });
  if (file && !(file.type in DOC_FILE_TYPES)) return fail("invalid", { file: "fileType" });
  if (file && file.size > DOC_MAX_BYTES) return fail("invalid", { file: "fileTooLarge" });
  const context = await staffContext();
  if (!context.ok) return context.result;
  const name = file ? `${(file.name.replace(/\.[^.]+$/, "") || "document").slice(0, 100)}.${DOC_FILE_TYPES[file.type]}` : null;
  const { data, error } = await context.supabase.rpc("gov_doc_add_version", {
    p_document: documentId, p_note: note, p_body: body, p_file_name: name, p_mime_type: file?.type ?? null, p_size: file?.size ?? null,
  });
  if (error) return failure(error);
  const created = (data ?? {}) as { id?: string; storage_path?: string | null };
  if (file && created.storage_path) {
    const upload = await context.supabase.storage.from(BUCKET).upload(created.storage_path, file, { contentType: file.type, upsert: false });
    if (upload.error) {
      console.error("[governance] upload", upload.error.message);
      if (created.id) await context.supabase.rpc("gov_doc_drop_draft", { p_version: created.id });
      return fail(/row-level security|not authorized|403/i.test(upload.error.message) ? "notAllowed" : "failed");
    }
  }
  refresh();
  return { ok: true, id: created.id ?? "ok" };
}

/** Throws a draft version away, its file first. */
export async function dropDocumentDraft(versionId: string): Promise<ActionResult> {
  if (!validId(versionId)) return fail("invalid");
  return write(null, null, async (context) => {
    const { data: row } = await context.supabase.from("gov_document_versions").select("storage_path, status").eq("id", versionId).maybeSingle();
    if (!row || row.status !== "draft") return { error: { code: "42501" } };
    if (row.storage_path) await context.supabase.storage.from(BUCKET).remove([row.storage_path]);
    return context.supabase.rpc("gov_doc_drop_draft", { p_version: versionId }).then((result) => (result.error ? result : { error: null, data: versionId }));
  });
}

export async function approveDocumentVersion(versionId: string): Promise<ActionResult> {
  if (!validId(versionId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("gov_doc_approve", { p_version: versionId }).then((result) => (result.error ? result : { error: null, data: versionId })));
}

export async function archiveDocument(documentId: string): Promise<ActionResult> {
  if (!validId(documentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("gov_doc_archive", { p_document: documentId }).then((result) => (result.error ? result : { error: null, data: documentId })));
}

/** A two-minute link to a version's file, given only if the database lets the caller read it. */
export async function openDocumentFile(versionId: string): Promise<{ ok: true; url: string } | { ok: false }> {
  if (!validId(versionId)) return { ok: false };
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  const { data: row } = await context.supabase.from("gov_document_versions").select("storage_path").eq("id", versionId).maybeSingle();
  if (!row?.storage_path) return { ok: false };
  const { data, error } = await context.supabase.storage.from(BUCKET).createSignedUrl(row.storage_path, 120);
  return error || !data ? { ok: false } : { ok: true, url: data.signedUrl };
}

// Meetings ------------------------------------------------------------------------------------------

const meetingSchema = z
  .object({
    body: option(MEETING_BODIES),
    title: required(200),
    branch_id: optionalUuid,
    date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid"),
    time: z.string().trim().regex(/^\d{2}:\d{2}$/, "timeInvalid"),
    end_time: z.string().trim().default("").refine((value) => value === "" || /^\d{2}:\d{2}$/.test(value), "timeInvalid"),
    location: optionalText(200),
    online_link: z.string().trim().max(500, "tooLong").default("").refine((value) => value === "" || /^https:\/\/\S+$/.test(value), "urlInvalid").transform((value) => value || null),
    confidential: z.union([z.boolean(), z.string()]).default("").transform((value) => value === true || value === "on"),
    quorum: z.string().trim().default("").refine((value) => value === "" || (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 500), "numberInvalid").transform((value) => (value ? Number(value) : null)),
    zone: z.string().max(60).default("UTC"),
  })
  .refine((v) => !v.end_time || v.end_time > v.time, { path: ["end_time"], message: "endBeforeStart" });

export async function saveMeeting(meetingId: string | null, formData: FormData): Promise<ActionResult> {
  if (meetingId && !validId(meetingId)) return fail("invalid");
  return write(meetingSchema, formData, (context, v) => {
    const starts = zonedInstant(v.date, v.time, v.zone);
    const ends = v.end_time ? zonedInstant(v.date, v.end_time, v.zone) : null;
    if (!starts) return Promise.resolve({ error: { code: "22023" } });
    return context.supabase.rpc("gov_meeting_save", {
      p_meeting: meetingId, p_organization_id: context.organizationId, p_branch_id: v.branch_id, p_body: v.body, p_title: v.title,
      p_starts_at: starts, p_ends_at: ends, p_location: v.location, p_online_link: v.online_link, p_confidential: v.confidential, p_quorum: v.quorum,
    });
  });
}

const run = (call: PromiseLike<Run>, id: string): PromiseLike<Run> => call.then((result) => (result.error ? result : { error: null, data: id }));

const inviteSchema2 = z.object({ person_id: z.string().refine(validId, "required"), role: option(INVITEE_ROLES) });
export async function inviteToMeeting(meetingId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(meetingId)) return fail("invalid");
  return write(inviteSchema2, formData, (context, v) => context.supabase.rpc("gov_meeting_invite", { p_meeting: meetingId, p_person: v.person_id, p_role: v.role }));
}
export async function uninviteFromMeeting(inviteeId: string): Promise<ActionResult> {
  if (!validId(inviteeId)) return fail("invalid");
  return write(null, null, (context) => run(context.supabase.rpc("gov_meeting_uninvite", { p_invitee: inviteeId }), inviteeId));
}
export async function markAttendance(inviteeId: string, attendance: (typeof ATTENDANCE)[number]): Promise<ActionResult> {
  if (!validId(inviteeId) || !(ATTENDANCE as readonly string[]).includes(attendance)) return fail("invalid");
  return write(null, null, (context) => run(context.supabase.rpc("gov_meeting_attendance", { p_invitee: inviteeId, p_attendance: attendance }), inviteeId));
}
const agendaSchema = z.object({ title: required(300), presenter: optionalText(120) });
export async function addAgendaItem(meetingId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(meetingId)) return fail("invalid");
  return write(agendaSchema, formData, (context, v) => context.supabase.rpc("gov_agenda_add", { p_meeting: meetingId, p_title: v.title, p_presenter: v.presenter }));
}
export async function removeAgendaItem(itemId: string): Promise<ActionResult> {
  if (!validId(itemId)) return fail("invalid");
  return write(null, null, (context) => run(context.supabase.rpc("gov_agenda_remove", { p_item: itemId }), itemId));
}
const notesSchema = z.object({ notes: optionalText(10000) });
export async function saveAgendaNotes(itemId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(itemId)) return fail("invalid");
  return write(notesSchema, formData, (context, v) => run(context.supabase.rpc("gov_agenda_note", { p_item: itemId, p_notes: v.notes }), itemId));
}
const closeSchema = z.object({ reason: optionalText(500) });
export async function closeMeeting(meetingId: string, status: "held" | "cancelled", formData: FormData): Promise<ActionResult> {
  if (!validId(meetingId) || !["held", "cancelled"].includes(status)) return fail("invalid");
  const schema = status === "cancelled" ? closeSchema.refine((v) => Boolean(v.reason), { path: ["reason"], message: "required" }) : closeSchema;
  return write(schema, formData, (context, v) => run(context.supabase.rpc("gov_meeting_close", { p_meeting: meetingId, p_status: status, p_reason: v.reason }), meetingId));
}
const minutesSchema = z.object({ minutes: required(100000, 1) });
export async function saveMinutes(meetingId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(meetingId)) return fail("invalid");
  return write(minutesSchema, formData, (context, v) => run(context.supabase.rpc("gov_minutes_save", { p_meeting: meetingId, p_minutes: v.minutes }), meetingId));
}
export async function approveMinutes(meetingId: string): Promise<ActionResult> {
  if (!validId(meetingId)) return fail("invalid");
  return write(null, null, (context) => run(context.supabase.rpc("gov_minutes_approve", { p_meeting: meetingId }), meetingId));
}
const count = z.string().trim().default("").refine((value) => value === "" || (/^\d+$/.test(value) && Number(value) <= 10000), "numberInvalid").transform((value) => (value === "" ? null : Number(value)));
const resolutionSchema = z.object({ title: required(300), text: required(10000), votes_for: count, votes_against: count, votes_abstain: count, outcome: option(OUTCOMES) });
export async function addResolution(meetingId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(meetingId)) return fail("invalid");
  return write(resolutionSchema, formData, (context, v) =>
    context.supabase.rpc("gov_resolution_add", { p_meeting: meetingId, p_title: v.title, p_text: v.text, p_for: v.votes_for, p_against: v.votes_against, p_abstain: v.votes_abstain, p_outcome: v.outcome }));
}
export async function removeResolution(resolutionId: string): Promise<ActionResult> {
  if (!validId(resolutionId)) return fail("invalid");
  return write(null, null, (context) => run(context.supabase.rpc("gov_resolution_remove", { p_resolution: resolutionId }), resolutionId));
}
const actionSchema = z.object({ title: required(300), person_id: optionalUuid, resolution_id: optionalUuid, due_on: optionalDate });
export async function addMeetingAction(meetingId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(meetingId)) return fail("invalid");
  return write(actionSchema, formData, (context, v) =>
    context.supabase.rpc("gov_action_add", { p_meeting: meetingId, p_resolution: v.resolution_id, p_title: v.title, p_person: v.person_id, p_due_on: v.due_on }));
}
const actionUpdateSchema = z.object({ note: optionalText(2000) });
export async function updateMeetingAction(actionId: string, status: "done" | "cancelled" | "open", formData: FormData): Promise<ActionResult> {
  if (!validId(actionId) || !["done", "cancelled", "open"].includes(status)) return fail("invalid");
  return write(actionUpdateSchema, formData, (context, v) => run(context.supabase.rpc("gov_action_update", { p_action: actionId, p_status: status, p_note: v.note }), actionId));
}
export async function answerMeeting(meetingId: string, answer: "accepted" | "declined"): Promise<ActionResult> {
  if (!validId(meetingId) || !["accepted", "declined"].includes(answer)) return fail("invalid");
  return write(null, null, (context) => run(context.supabase.rpc("gov_meeting_answer", { p_meeting: meetingId, p_answer: answer }), meetingId));
}
