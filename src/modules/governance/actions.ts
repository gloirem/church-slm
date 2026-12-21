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
import { DP_CHANNELS, DP_KINDS, DP_NEEDS_DETAILS } from "./model";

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
