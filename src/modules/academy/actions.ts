"use server";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { refresh } from "next/cache";
import * as z from "zod";
import { churchForHost } from "@/lib/tenant/host";
import { localizePath } from "@/lib/routing";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext, type Failure } from "@/modules/members/context";
import { emailInvitation } from "@/modules/comms/invitation-email";
import { loginPhone } from "@/modules/auth/phone";
import { inviteToPortal } from "@/modules/portal/actions";
import { hashInvitationToken, newInvitationToken } from "@/modules/portal/tokens";
import { requestOrigin } from "@/modules/website/site-files";
import {
  ASSESSMENT_KINDS,
  ATTENDANCE_STATUSES,
  CATALOGUE_STATUSES,
  CLASS_STATUSES,
  CONTENT_TYPES,
  CURRENCIES,
  DELIVERIES,
  FEE_KINDS,
  LESSON_KINDS,
  MAX_CONTENT_BYTES,
  MAX_SIGNATURE_BYTES,
  MAX_SUBMISSION_BYTES,
  PACES,
  parseOptions,
  PAYMENT_METHODS,
  QUESTION_KINDS,
  SESSION_KINDS,
  SESSION_STATUSES,
  storedFileName,
  STUDENT_STATUSES,
  SUBMISSION_TYPES,
  type TakeQuestion,
} from "./model";

const CONTENT = "academy-content";
const SUBMISSIONS = "academy-submissions";
const validId = (id: unknown): id is string => typeof id === "string" && UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalUuid = z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null);
const text = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const required = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? "tooShort" : "required").max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "dateInvalid");
const optionalDate = z.string().trim().default("").pipe(z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "dateInvalid")).transform((value) => value || null);
const option = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]], "optionInvalid");
const amount = (max: number) => z.string().trim().default("").transform((value) => (value === "" ? null : Number(value.replace(/\s/g, "").replace(",", ".")))).pipe(z.number("amountInvalid").min(0, "amountInvalid").max(max, "amountInvalid").nullable());
const positive = (max: number) => z.string().trim().transform((value) => Number(value.replace(/\s/g, "").replace(",", "."))).pipe(z.number("amountInvalid").positive("amountInvalid").max(max, "amountInvalid"));
const whole = (min: number, max: number) => z.coerce.number("amountInvalid").int("amountInvalid").min(min, "amountInvalid").max(max, "amountInvalid");
const optionalWhole = (min: number, max: number) => z.string().trim().default("").transform((value) => (value === "" ? null : Number(value))).pipe(z.number("amountInvalid").int("amountInvalid").min(min, "amountInvalid").max(max, "amountInvalid").nullable());
const checked = z.union([z.boolean(), z.string()]).default("").transform((value) => value === true || value === "on" || value === "true");
const phone = z.string().trim().max(40, "tooLong").default("").pipe(z.string().regex(/^(\+?[0-9][0-9 ().-]{5,38})?$/, "phoneInvalid")).transform((value) => value || null);
const email = z.string().trim().max(200, "tooLong").default("").pipe(z.union([z.literal(""), z.email("emailInvalid")])).transform((value) => value.toLowerCase() || null);
const url = z.string().trim().max(500, "tooLong").default("").pipe(z.string().regex(/^(https:\/\/\S+)?$/, "urlInvalid")).transform((value) => value || null);
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/, "codeInvalid");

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

// Settings and catalogue ------------------------------------------------------------------------
export async function setUpAcademy(): Promise<ActionResult> {
  return write(null, null, (context) => context.supabase.rpc("academy_setup", { p_organization_id: context.organizationId }).then(done));
}
const settingsSchema = z.object({
  student_prefix: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, "codeInvalid"),
  certificate_prefix: z.string().trim().toUpperCase().regex(/^[A-Z]{2,6}$/, "codeInvalid"),
  pass_mark: whole(1, 100),
  grade_bands: z.string().trim().max(400, "tooLong").default(""),
  applications_open: checked,
  requires_payment: checked,
  finance_account: optionalUuid,
});
/** Grade bands typed one per line: "A 90". */
function parseBands(value: string): { min: number; label: string }[] | null {
  if (!value.trim()) return null;
  const bands = value.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const match = /^(\S{1,10})\s+(\d{1,3})$/.exec(line);
    return match ? { label: match[1], min: Number(match[2]) } : null;
  });
  return bands.every((band) => band && band.min <= 100) && bands.length <= 12 ? (bands as { min: number; label: string }[]) : null;
}
export async function saveAcademySettings(formData: FormData): Promise<ActionResult> {
  const bands = parseBands(String(formData.get("grade_bands") ?? ""));
  if (String(formData.get("grade_bands") ?? "").trim() && !bands) return fail("invalid", { grade_bands: "optionInvalid" });
  return write(settingsSchema, formData, (context, values) =>
    context.supabase
      .rpc("academy_save_settings", {
        p_organization_id: context.organizationId,
        p_student_prefix: values.student_prefix,
        p_certificate_prefix: values.certificate_prefix,
        p_pass_mark: values.pass_mark,
        p_grade_bands: bands,
        p_applications_open: values.applications_open,
        p_requires_payment: values.requires_payment,
        p_finance_account: values.finance_account,
      })
      .then(done),
  );
}
const schoolSchema = z.object({ code: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9_]{1,29}$/, "codeInvalid"), name: required(120, 2), description: text(2000), active: checked });
export async function saveSchool(schoolId: string | null, formData: FormData): Promise<ActionResult> {
  if (schoolId && !validId(schoolId)) return fail("invalid");
  return write(schoolSchema, formData, (context, values) =>
    schoolId
      ? context.supabase.from("academy_schools").update(values).eq("id", schoolId).select("id").maybeSingle()
      : context.supabase.from("academy_schools").insert({ organization_id: context.organizationId, ...values, active: true }).select("id").maybeSingle(),
  );
}
const programmeSchema = z.object({ school_id: uuid, code, title: required(160, 3), description: text(4000), open_to_external: checked, status: option(CATALOGUE_STATUSES) });
export async function saveProgramme(programmeId: string | null, formData: FormData): Promise<ActionResult> {
  if (programmeId && !validId(programmeId)) return fail("invalid");
  return write(programmeSchema, formData, (context, values) =>
    programmeId
      ? context.supabase.from("academy_programmes").update(values).eq("id", programmeId).select("id").maybeSingle()
      : context.supabase.from("academy_programmes").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
const courseSchema = z.object({
  school_id: uuid,
  code,
  title: required(160, 3),
  description: text(4000),
  objectives: text(4000),
  duration_hours: amount(2000),
  pass_mark: optionalWhole(1, 100),
  min_lesson_percent: whole(0, 100),
  min_attendance_percent: whole(0, 100),
  open_to_external: checked,
  status: option(CATALOGUE_STATUSES),
});
export async function saveCourse(courseId: string | null, formData: FormData): Promise<ActionResult> {
  if (courseId && !validId(courseId)) return fail("invalid");
  return write(courseSchema, formData, (context, values) =>
    courseId
      ? context.supabase.from("academy_courses").update(values).eq("id", courseId).select("id").maybeSingle()
      : context.supabase.from("academy_courses").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
const linkSchema = z.object({ course_id: uuid, required: checked, sort_order: whole(1, 999) });
export async function addProgrammeCourse(programmeId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(programmeId)) return fail("invalid");
  return write(linkSchema, formData, (context, values) =>
    context.supabase.from("academy_programme_courses").insert({ organization_id: context.organizationId, programme_id: programmeId, ...values }).select("id").maybeSingle(),
  );
}
export async function removeProgrammeCourse(linkId: string): Promise<ActionResult> {
  if (!validId(linkId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_programme_courses").delete().eq("id", linkId).select("id").maybeSingle());
}
const prerequisiteSchema = z.object({ required_course_id: uuid });
export async function addPrerequisite(courseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(courseId)) return fail("invalid");
  return write(prerequisiteSchema, formData, (context, values) =>
    context.supabase.from("academy_prerequisites").insert({ organization_id: context.organizationId, course_id: courseId, ...values }).select("id").maybeSingle(),
  );
}
export async function removePrerequisite(linkId: string): Promise<ActionResult> {
  if (!validId(linkId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_prerequisites").delete().eq("id", linkId).select("id").maybeSingle());
}

// Course content -------------------------------------------------------------------------------
const moduleSchema = z.object({ title: required(160, 2), sort_order: whole(1, 999) });
export async function saveModule(courseId: string, moduleId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(courseId) || (moduleId && !validId(moduleId))) return fail("invalid");
  return write(moduleSchema, formData, (context, values) =>
    moduleId
      ? context.supabase.from("academy_modules").update(values).eq("id", moduleId).select("id").maybeSingle()
      : context.supabase.from("academy_modules").insert({ organization_id: context.organizationId, course_id: courseId, ...values }).select("id").maybeSingle(),
  );
}
export async function deleteModule(moduleId: string): Promise<ActionResult> {
  if (!validId(moduleId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_modules").delete().eq("id", moduleId).select("id").maybeSingle());
}
const lessonSchema = z.object({
  module_id: uuid,
  title: required(160, 2),
  kind: option(LESSON_KINDS),
  body: text(20000),
  video_url: url,
  duration_minutes: optionalWhole(1, 600),
  sort_order: whole(1, 999),
  published: checked,
});
export async function saveLesson(courseId: string, lessonId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(courseId) || (lessonId && !validId(lessonId))) return fail("invalid");
  return write(lessonSchema, formData, (context, values) => {
    if (values.kind === "video" && !values.video_url) return Promise.resolve(refused("video link"));
    return lessonId
      ? context.supabase.from("academy_lessons").update(values).eq("id", lessonId).select("id").maybeSingle()
      : context.supabase.from("academy_lessons").insert({ organization_id: context.organizationId, course_id: courseId, ...values }).select("id").maybeSingle();
  });
}
export async function deleteLesson(lessonId: string): Promise<ActionResult> {
  if (!validId(lessonId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_lessons").delete().eq("id", lessonId).select("id").maybeSingle());
}

/**
 * A one-time upload link for a private file. The path is decided here; the
 * storage rules check, at signing, that the caller may write there.
 */
export type UploadTicket = { ok: true; path: string; url: string } | Failure;
export async function prepareUpload(target: { course?: string; assessment?: string; student?: string; signature?: true }, fileName: string, mimeType: string, size: number): Promise<UploadTicket> {
  const context = await staffContext();
  if (!context.ok) return context.result;
  let bucket = CONTENT;
  let path: string;
  if (target.course) {
    if (!validId(target.course)) return fail("invalid");
    const type = CONTENT_TYPES[mimeType];
    if (!type) return fail("invalid", { file: "fileType" });
    if (!(size > 0 && size <= MAX_CONTENT_BYTES)) return fail("invalid", { file: "fileTooLarge" });
    path = `${context.organizationId}/${target.course}/${randomUUID()}/${storedFileName(fileName, type.ext)}`;
  } else if (target.signature) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(mimeType)) return fail("invalid", { file: "fileType" });
    if (!(size > 0 && size <= MAX_SIGNATURE_BYTES)) return fail("invalid", { file: "fileTooLarge" });
    path = `${context.organizationId}/signatures/${randomUUID()}/${storedFileName(fileName, CONTENT_TYPES[mimeType].ext)}`;
  } else if (target.assessment && target.student) {
    if (!validId(target.assessment) || !validId(target.student)) return fail("invalid");
    const ext = SUBMISSION_TYPES[mimeType];
    if (!ext) return fail("invalid", { file: "fileType" });
    if (!(size > 0 && size <= MAX_SUBMISSION_BYTES)) return fail("invalid", { file: "fileTooLarge" });
    bucket = SUBMISSIONS;
    path = `${context.organizationId}/${target.assessment}/${target.student}/${randomUUID()}/${storedFileName(fileName, ext)}`;
  } else {
    return fail("invalid");
  }
  const { data, error } = await context.supabase.storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[academy] upload link", error?.message);
    return fail(error && /row-level security|not authorized|403|unauthorized/i.test(error.message) ? "notAllowed" : "failed");
  }
  return { ok: true, path, url: data.signedUrl };
}

const resourceSchema = z.object({ path: z.string().max(400), title: required(160, 2), lesson_id: optionalUuid, mime_type: z.string().max(100), size_bytes: whole(1, MAX_CONTENT_BYTES) });
export async function saveResource(courseId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(courseId)) return fail("invalid");
  return write(resourceSchema, formData, (context, values) => {
    const type = CONTENT_TYPES[values.mime_type];
    if (!type || !values.path.startsWith(`${context.organizationId}/${courseId}/`)) return Promise.resolve(refused("file"));
    return context.supabase
      .from("academy_resources")
      .insert({ organization_id: context.organizationId, course_id: courseId, lesson_id: values.lesson_id, title: values.title, kind: type.kind, mime_type: values.mime_type, size_bytes: values.size_bytes, storage_path: values.path })
      .select("id")
      .maybeSingle();
  });
}
export async function deleteResource(resourceId: string): Promise<ActionResult> {
  if (!validId(resourceId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data: row } = await context.supabase.from("academy_resources").select("storage_path").eq("id", resourceId).maybeSingle();
  if (!row) return fail("notAllowed");
  const removed = await context.supabase.storage.from(CONTENT).remove([row.storage_path]);
  if (removed.error) return fail("failed");
  const { error } = await context.supabase.from("academy_resources").delete().eq("id", resourceId);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: resourceId };
}

/** A two-minute link to a private file, given only when the database lets the caller read it. */
export async function openAcademyFile(kind: "resource" | "submission" | "signature", id: string): Promise<{ ok: true; url: string } | { ok: false }> {
  if (!validId(id)) return { ok: false };
  const context = await staffContext();
  if (!context.ok) return { ok: false };
  let bucket = CONTENT;
  let path: string | null = null;
  if (kind === "resource") {
    path = (await context.supabase.from("academy_resources").select("storage_path").eq("id", id).maybeSingle()).data?.storage_path ?? null;
  } else if (kind === "submission") {
    bucket = SUBMISSIONS;
    path = (await context.supabase.from("academy_submissions").select("file_path").eq("id", id).maybeSingle()).data?.file_path ?? null;
  } else {
    path = (await context.supabase.from("academy_signatories").select("signature_path").eq("id", id).maybeSingle()).data?.signature_path ?? null;
  }
  if (!path) return { ok: false };
  const { data, error } = await context.supabase.storage.from(bucket).createSignedUrl(path, 120);
  return error || !data ? { ok: false } : { ok: true, url: data.signedUrl };
}

// Assessments -----------------------------------------------------------------------------------
const assessmentSchema = z.object({
  kind: option(ASSESSMENT_KINDS),
  module_id: optionalUuid,
  title: required(160, 2),
  instructions: text(6000),
  max_score: positive(1000),
  weight: whole(0, 100),
  max_attempts: whole(1, 10),
  retake_rule: option(["best", "last"] as const),
  time_limit_minutes: optionalWhole(1, 600),
  file_allowed: checked,
  required: checked,
  published: checked,
});
export async function saveAssessment(courseId: string, assessmentId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(courseId) || (assessmentId && !validId(assessmentId))) return fail("invalid");
  return write(assessmentSchema, formData, (context, values) => {
    const row = { ...values, time_limit_minutes: values.kind === "quiz" || values.kind === "exam" ? values.time_limit_minutes : null };
    return assessmentId
      ? context.supabase.from("academy_assessments").update(row).eq("id", assessmentId).select("id").maybeSingle()
      : context.supabase.from("academy_assessments").insert({ organization_id: context.organizationId, course_id: courseId, ...row }).select("id").maybeSingle();
  });
}
export async function deleteAssessment(assessmentId: string): Promise<ActionResult> {
  if (!validId(assessmentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_assessments").delete().eq("id", assessmentId).select("id").maybeSingle());
}
const questionSchema = z.object({ kind: option(QUESTION_KINDS), prompt: required(3000, 2), options: z.string().max(4000).default(""), answers: z.string().max(1000).default(""), points: positive(100), sort_order: whole(1, 999) });
export async function addQuestion(assessmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(assessmentId)) return fail("invalid");
  return write(questionSchema, formData, (context, values) => {
    let options: { id: string; text: string }[] | null = null;
    let key: string[] | null = null;
    if (values.kind === "single" || values.kind === "multiple") {
      const parsed = parseOptions(values.options);
      if (parsed.options.length < 2 || parsed.correct.length === 0 || (values.kind === "single" && parsed.correct.length !== 1)) return Promise.resolve(refused("options"));
      options = parsed.options;
      key = parsed.correct;
    } else if (values.kind === "short") {
      key = values.answers.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 10);
      if (key.length === 0) return Promise.resolve(refused("answers"));
    }
    return context.supabase
      .from("academy_questions")
      .insert({ organization_id: context.organizationId, assessment_id: assessmentId, kind: values.kind, prompt: values.prompt, options, answer_key: key, points: values.points, sort_order: values.sort_order })
      .select("id")
      .maybeSingle();
  });
}
export async function deleteQuestion(questionId: string): Promise<ActionResult> {
  if (!validId(questionId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_questions").delete().eq("id", questionId).select("id").maybeSingle());
}

// Students, applications, instructors -----------------------------------------------------------
const studentSchema = z.object({
  person_id: optionalUuid,
  first_name: required(80),
  last_name: required(80),
  phone,
  email,
  city: text(120),
  branch_id: uuid,
  note: text(1000),
});
export async function registerStudent(formData: FormData): Promise<ActionResult> {
  return write(studentSchema, formData, (context, values) =>
    context.supabase
      .from("academy_students")
      .insert({ organization_id: context.organizationId, ...values, external: values.person_id === null })
      .select("id")
      .maybeSingle(),
  );
}
const studentEditSchema = z.object({ first_name: required(80), last_name: required(80), phone, email, city: text(120), status: option(STUDENT_STATUSES), note: text(1000) });
export async function saveStudent(studentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(studentId)) return fail("invalid");
  return write(studentEditSchema, formData, (context, values) => context.supabase.from("academy_students").update(values).eq("id", studentId).select("id").maybeSingle());
}
export type InviteResult = { ok: true; link: string; email: string; emailed: boolean | null } | Failure;
const inviteSchema = z.object({ email: z.email("emailInvalid").max(200, "tooLong") });
/** Creates a secret Academy link (only its hash is kept) and returns it once, for the staff member to pass on. */
export async function inviteToAcademy(kind: "student" | "instructor", id: string, locale: string, formData: FormData): Promise<InviteResult> {
  if (!validId(id)) return fail("invalid");
  const parsed = inviteSchema.safeParse(readForm(formData));
  if (!parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  if (!church) return fail("failed");
  const token = newInvitationToken();
  const address = parsed.data.email.toLowerCase();
  const { error } =
    kind === "student"
      ? await context.supabase.rpc("academy_invite_student", { p_student: id, p_email: address, p_token_hash: hashInvitationToken(token) })
      : await context.supabase.rpc("academy_invite_instructor", { p_instructor: id, p_email: address, p_token_hash: hashInvitationToken(token) });
  if (error) return failure(error);
  const link = `${requestOrigin(church, host)}${localizePath(locale === "en" ? "en" : "fr", `/invitation/${token}`)}`;
  const emailed = formData.get("by_email") === "on" ? await emailInvitation(context.supabase, kind, token, link) : null;
  refresh();
  return { ok: true, link, email: address, emailed };
}

export type AccessLinkResult = { ok: true; link: string; phone: string | null; kind: "invitation" | "password" } | Failure;
/**
 * The access of a student, to send by WhatsApp. Somebody who is not a member:
 * an invitation the first time, a new password afterwards. A member receives
 * the ordinary invitation to their own space, which holds their courses too.
 */
export async function studentAccessLink(studentId: string, locale: string, formData: FormData): Promise<AccessLinkResult> {
  if (!validId(studentId)) return fail("invalid");
  const phone = loginPhone(String(formData.get("phone") ?? ""));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const host = (await headers()).get("host");
  const church = churchForHost(host);
  if (!church) return fail("failed");
  const { data: student } = await context.supabase.from("academy_students").select("id, external, person_id, profile_id").eq("id", studentId).maybeSingle();
  if (!student) return fail("notAllowed");
  if (!phone && !student.profile_id) return fail("invalid", { phone: "phoneInvalid" });
  if (student.person_id) {
    const invited = new FormData();
    invited.set("email", phone ?? "");
    const outcome = await inviteToPortal(student.person_id, locale, invited);
    return outcome.ok ? { ok: true, link: outcome.link, phone, kind: "invitation" } : outcome;
  }
  const token = newInvitationToken();
  const { data, error } = await context.supabase.rpc("academy_student_link", { p_student: studentId, p_phone: phone, p_token_hash: hashInvitationToken(token) });
  if (error?.code === "23505") return fail("invalid", { phone: "phoneTaken" });
  if (error) return failure(error);
  const kind = data === "password" ? "password" : "invitation";
  const path = localizePath(locale === "en" ? "en" : "fr", kind === "password" ? `/reset-password/${token}` : `/invitation/${token}`);
  refresh();
  return { ok: true, link: `${requestOrigin(church, host)}${path}`, phone, kind };
}

const applicationSchema = z.object({ decision: option(["accepted", "declined"] as const), branch_id: uuid, person_id: optionalUuid, note: text(1000) });
export async function decideApplication(applicationId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(applicationId)) return fail("invalid");
  return write(applicationSchema, formData, (context, values) =>
    context.supabase.rpc("academy_decide_application", { p_application: applicationId, p_decision: values.decision, p_branch: values.branch_id, p_note: values.note, p_person: values.person_id }).then((result) => (result.error ? result : { error: null, data: result.data ?? "ok" })),
  );
}

const instructorSchema = z.object({
  person_id: optionalUuid,
  kind: option(["central", "branch"] as const),
  branch_id: optionalUuid,
  first_name: required(80),
  last_name: required(80),
  phone,
  email,
  qualifications: text(3000),
  bio: text(3000),
});
export async function addInstructor(formData: FormData): Promise<ActionResult> {
  return write(instructorSchema, formData, (context, values) => {
    if ((values.kind === "branch") !== (values.branch_id !== null)) return Promise.resolve(refused("branch"));
    return context.supabase.from("academy_instructors").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle();
  });
}
const instructorEditSchema = z.object({ first_name: required(80), last_name: required(80), phone, email, qualifications: text(3000), bio: text(3000) });
export async function saveInstructor(instructorId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(instructorId)) return fail("invalid");
  return write(instructorEditSchema, formData, (context, values) => context.supabase.from("academy_instructors").update(values).eq("id", instructorId).select("id").maybeSingle());
}
export async function setInstructorStatus(instructorId: string, status: "approved" | "suspended" | "retired"): Promise<ActionResult> {
  if (!validId(instructorId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("academy_set_instructor_status", { p_instructor: instructorId, p_status: status }).then(done));
}

// Classes, enrolment, sessions ------------------------------------------------------------------
const classSchema = z.object({
  course_id: uuid,
  branch_id: uuid,
  title: required(160, 2),
  pace: option(PACES),
  delivery: option(DELIVERIES),
  starts_on: optionalDate,
  ends_on: optionalDate,
  place: text(200),
  meeting_url: url,
  capacity: optionalWhole(1, 5000),
  self_enrol: checked,
  status: option(CLASS_STATUSES),
});
export async function saveClass(classId: string | null, formData: FormData): Promise<ActionResult> {
  if (classId && !validId(classId)) return fail("invalid");
  return write(classSchema, formData, (context, values) =>
    classId
      ? context.supabase.from("academy_classes").update(values).eq("id", classId).select("id").maybeSingle()
      : context.supabase.from("academy_classes").insert({ organization_id: context.organizationId, ...values }).select("id").maybeSingle(),
  );
}
const assignSchema = z.object({ instructor_id: uuid, role: option(["lead", "assistant"] as const), can_grade: checked });
export async function assignInstructor(classId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(classId)) return fail("invalid");
  return write(assignSchema, formData, (context, values) =>
    context.supabase.from("academy_class_instructors").insert({ organization_id: context.organizationId, class_id: classId, ...values }).select("id").maybeSingle(),
  );
}
export async function removeInstructor(assignmentId: string): Promise<ActionResult> {
  if (!validId(assignmentId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_class_instructors").delete().eq("id", assignmentId).select("id").maybeSingle());
}
const enrolSchema = z.object({ student_id: uuid, programme_enrolment_id: optionalUuid, override: text(500) });
export async function enrolStudent(classId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(classId)) return fail("invalid");
  return write(enrolSchema, formData, (context, values) =>
    context.supabase.rpc("academy_enrol", { p_student: values.student_id, p_class: classId, p_programme_enrolment: values.programme_enrolment_id, p_override: values.override }),
  );
}
const decisionSchema = z.object({ decision: option(["enrolled", "declined"] as const), note: text(500) });
export async function decideEnrolment(enrolmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(enrolmentId)) return fail("invalid");
  return write(decisionSchema, formData, (context, values) => context.supabase.rpc("academy_decide_enrolment", { p_enrolment: enrolmentId, p_decision: values.decision, p_note: values.note }).then(done));
}
const noteSchema = z.object({ note: text(500) });
export async function withdrawEnrolment(enrolmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(enrolmentId)) return fail("invalid");
  return write(noteSchema, formData, (context, values) => context.supabase.rpc("academy_withdraw", { p_enrolment: enrolmentId, p_note: values.note }).then(done));
}
const programmeEnrolSchema = z.object({ programme_id: uuid });
export async function enrolProgramme(studentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(studentId)) return fail("invalid");
  return write(programmeEnrolSchema, formData, (context, values) => context.supabase.rpc("academy_enrol_programme", { p_student: studentId, p_programme: values.programme_id }));
}
/** A member's first request also opens their student record. */
export async function requestEnrolment(classId: string, isStudent: boolean): Promise<ActionResult> {
  if (!validId(classId)) return fail("invalid");
  return write(null, null, async (context) => {
    if (!isStudent) {
      const joined = await context.supabase.rpc("academy_join", { p_organization_id: context.organizationId });
      if (joined.error) return joined;
    }
    return context.supabase.rpc("academy_request_enrolment", { p_class: classId });
  });
}
const sessionSchema = z.object({
  kind: option(SESSION_KINDS),
  topic: required(200, 2),
  starts_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "dateInvalid"),
  duration_minutes: optionalWhole(5, 600),
  place: text(200),
  meeting_url: url,
  recording_url: url,
  status: option(SESSION_STATUSES),
  time_zone: z.string().max(60).default("UTC"),
});
/** "2027-01-15T18:00" in the church's time zone, as an instant. */
function zoned(local: string, timeZone: string): string {
  const guess = new Date(`${local}:00Z`);
  const shown = new Date(guess.toLocaleString("en-US", { timeZone }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (shown.getTime() - utc.getTime())).toISOString();
}
export async function saveSession(classId: string, sessionId: string | null, formData: FormData): Promise<ActionResult> {
  if (!validId(classId) || (sessionId && !validId(sessionId))) return fail("invalid");
  return write(sessionSchema, formData, (context, { duration_minutes, time_zone, starts_at, ...values }) => {
    const start = zoned(starts_at, time_zone);
    const row = { ...values, starts_at: start, ends_at: duration_minutes ? new Date(new Date(start).getTime() + duration_minutes * 60_000).toISOString() : null };
    return sessionId
      ? context.supabase.from("academy_sessions").update(row).eq("id", sessionId).select("id").maybeSingle()
      : context.supabase.from("academy_sessions").insert({ organization_id: context.organizationId, class_id: classId, ...row }).select("id").maybeSingle();
  });
}
/** One radio group per student: status_<enrolmentId>. */
export async function recordAttendance(sessionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(sessionId)) return fail("invalid");
  const rows: { enrolment_id: string; status: (typeof ATTENDANCE_STATUSES)[number] }[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("status_")) continue;
    const enrolment = key.slice(7);
    if (validId(enrolment) && (ATTENDANCE_STATUSES as readonly string[]).includes(String(value))) rows.push({ enrolment_id: enrolment, status: value as (typeof ATTENDANCE_STATUSES)[number] });
  }
  if (rows.length === 0 || rows.length > 500) return fail("invalid");
  return write(null, null, (context) =>
    context.supabase
      .from("academy_attendance")
      .upsert(rows.map((row) => ({ organization_id: context.organizationId, session_id: sessionId, ...row })), { onConflict: "session_id,enrolment_id" })
      .select("id")
      .then((result) => (result.error ? result : { error: null, data: (result.data ?? []).length ? "ok" : null })),
  );
}
const announcementSchema = z.object({ title: required(160, 2), body: required(4000, 2) });
export async function postAnnouncement(classId: string | null, formData: FormData): Promise<ActionResult> {
  if (classId && !validId(classId)) return fail("invalid");
  return write(announcementSchema, formData, (context, values) =>
    context.supabase.from("academy_announcements").insert({ organization_id: context.organizationId, class_id: classId, ...values }).select("id").maybeSingle(),
  );
}
export async function deleteAnnouncement(announcementId: string): Promise<ActionResult> {
  if (!validId(announcementId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_announcements").delete().eq("id", announcementId).select("id").maybeSingle());
}
const completeSchema = z.object({ decision: option(["completed", "failed"] as const), note: text(500) });
export async function completeEnrolment(enrolmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(enrolmentId)) return fail("invalid");
  return write(completeSchema, formData, (context, values) => context.supabase.rpc("academy_complete", { p_enrolment: enrolmentId, p_decision: values.decision, p_note: values.note }).then(done));
}

// Learning and assessment ----------------------------------------------------------------------
export async function markLesson(enrolmentId: string, lessonId: string, doneFlag: boolean): Promise<ActionResult> {
  if (!validId(enrolmentId) || !validId(lessonId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("academy_mark_lesson", { p_enrolment: enrolmentId, p_lesson: lessonId, p_done: doneFlag }).then(done));
}
export type TakeResult =
  | { ok: true; submissionId: string; attempt: number; deadline: string | null; questions: TakeQuestion[]; answers: Record<string, unknown>; text: string | null }
  | Failure;
export async function startAssessment(assessmentId: string, enrolmentId: string): Promise<TakeResult> {
  if (!validId(assessmentId) || !validId(enrolmentId)) return fail("invalid");
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { data, error } = await context.supabase.rpc("academy_take", { p_assessment: assessmentId, p_enrolment: enrolmentId });
  if (error || !data) return error ? failure(error) : fail("failed");
  const take = data as unknown as { submission_id: string; attempt: number; deadline_at: string | null; questions: TakeQuestion[]; answers: Record<string, unknown>; text_answer: string | null };
  return { ok: true, submissionId: take.submission_id, attempt: take.attempt, deadline: take.deadline_at, questions: take.questions, answers: take.answers ?? {}, text: take.text_answer };
}
/** Answers come as q_<questionId> fields (several values for multiple choice); text and file are optional. */
export async function submitAssessment(submissionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(submissionId)) return fail("invalid");
  const answers: Record<string, string | string[]> = {};
  for (const key of new Set([...formData.keys()])) {
    if (!key.startsWith("q_") || !validId(key.slice(2))) continue;
    const values = formData.getAll(key).map((value) => String(value).slice(0, 2000));
    answers[key.slice(2)] = formData.get(`multi_${key.slice(2)}`) ? values : (values[0] ?? "");
  }
  const textAnswer = String(formData.get("text_answer") ?? "").trim().slice(0, 30000) || null;
  const filePath = String(formData.get("file_path") ?? "").trim() || null;
  return write(null, null, (context) => context.supabase.rpc("academy_submit", { p_submission: submissionId, p_answers: answers, p_text: textAnswer, p_file_path: filePath }));
}
const gradeSchema = z.object({ score: z.string().trim().transform((value) => Number(value.replace(",", "."))).pipe(z.number("amountInvalid").min(0, "amountInvalid").max(1000, "amountInvalid")), feedback: text(4000) });
export async function gradeSubmission(submissionId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(submissionId)) return fail("invalid");
  return write(gradeSchema, formData, (context, values) => context.supabase.rpc("academy_grade", { p_submission: submissionId, p_score: values.score, p_feedback: values.feedback }).then(done));
}
export async function recordPractical(assessmentId: string, enrolmentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(assessmentId) || !validId(enrolmentId)) return fail("invalid");
  return write(gradeSchema, formData, (context, values) => context.supabase.rpc("academy_record_practical", { p_assessment: assessmentId, p_enrolment: enrolmentId, p_score: values.score, p_feedback: values.feedback }));
}

// Certificates ---------------------------------------------------------------------------------
export async function issueCertificate(enrolmentId: string | null, programmeEnrolmentId: string | null): Promise<ActionResult> {
  if ((enrolmentId && !validId(enrolmentId)) || (programmeEnrolmentId && !validId(programmeEnrolmentId))) return fail("invalid");
  return write(null, null, (context) => context.supabase.rpc("academy_issue_certificate", { p_enrolment: enrolmentId, p_programme_enrolment: programmeEnrolmentId }));
}
const reasonSchema = z.object({ reason: required(500, 3) });
export async function revokeCertificate(certificateId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(certificateId)) return fail("invalid");
  return write(reasonSchema, formData, (context, values) => context.supabase.rpc("academy_revoke_certificate", { p_certificate: certificateId, p_reason: values.reason }).then(done));
}
export async function reissueCertificate(certificateId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(certificateId)) return fail("invalid");
  return write(reasonSchema, formData, (context, values) => context.supabase.rpc("academy_reissue_certificate", { p_certificate: certificateId, p_reason: values.reason }));
}
const signatorySchema = z.object({ name: required(120, 2), title: required(120, 2), sort_order: whole(1, 9), signature_path: z.string().max(400).default(""), active: checked });
export async function saveSignatory(signatoryId: string | null, formData: FormData): Promise<ActionResult> {
  if (signatoryId && !validId(signatoryId)) return fail("invalid");
  return write(signatorySchema, formData, (context, { signature_path, ...values }) => {
    if (signature_path && !signature_path.startsWith(`${context.organizationId}/signatures/`)) return Promise.resolve(refused("signature"));
    const row = { ...values, ...(signature_path ? { signature_path } : {}) };
    return signatoryId
      ? context.supabase.from("academy_signatories").update(row).eq("id", signatoryId).select("id").maybeSingle()
      : context.supabase.from("academy_signatories").insert({ organization_id: context.organizationId, ...row, active: true }).select("id").maybeSingle();
  });
}

// Fees and payments ----------------------------------------------------------------------------
const feeSchema = z.object({ kind: option(FEE_KINDS), course_id: optionalUuid, programme_id: optionalUuid, label: required(120, 2), amount: positive(100_000_000), currency: option(CURRENCIES), external_only: checked });
export async function addFee(formData: FormData): Promise<ActionResult> {
  return write(feeSchema, formData, (context, values) => {
    const row = { ...values, course_id: values.kind === "course" ? values.course_id : null, programme_id: values.kind === "programme" ? values.programme_id : null };
    if ((row.kind === "course" && !row.course_id) || (row.kind === "programme" && !row.programme_id)) return Promise.resolve(refused("fee target"));
    return context.supabase.from("academy_fees").insert({ organization_id: context.organizationId, ...row }).select("id").maybeSingle();
  });
}
export async function setFeeActive(feeId: string, active: boolean): Promise<ActionResult> {
  if (!validId(feeId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_fees").update({ active }).eq("id", feeId).select("id").maybeSingle());
}
const chargeSchema = z.object({ kind: option(["fee", "scholarship"] as const), label: required(160, 2), amount: positive(100_000_000), currency: option(CURRENCIES), sponsor: text(160), reason: text(500) });
export async function addCharge(studentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(studentId)) return fail("invalid");
  return write(chargeSchema, formData, (context, values) => {
    if (values.kind === "scholarship" && !values.reason) return Promise.resolve(refused("reason"));
    return context.supabase.from("academy_charges").insert({ organization_id: context.organizationId, student_id: studentId, ...values }).select("id").maybeSingle();
  });
}
export async function cancelCharge(chargeId: string): Promise<ActionResult> {
  if (!validId(chargeId)) return fail("invalid");
  return write(null, null, (context) => context.supabase.from("academy_charges").update({ status: "cancelled" }).eq("id", chargeId).eq("status", "active").select("id").maybeSingle());
}
const paymentSchema = z.object({ amount: positive(100_000_000), currency: option(CURRENCIES), received_on: date, method: option(PAYMENT_METHODS), reference: text(120) });
export async function recordPayment(studentId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(studentId)) return fail("invalid");
  return write(paymentSchema, formData, (context, values) =>
    context.supabase.rpc("academy_record_payment", { p_student: studentId, p_amount: values.amount, p_currency: values.currency, p_received_on: values.received_on, p_method: values.method, p_reference: values.reference }),
  );
}
