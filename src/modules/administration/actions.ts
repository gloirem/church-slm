"use server";
import { refresh } from "next/cache";
import * as z from "zod";
import type { ActionResult } from "@/modules/cms/actions";
import { fieldErrors, UUID_SCHEMA } from "@/modules/cms/schemas";
import { fail, failure, readForm, staffContext } from "@/modules/members/context";
import { joinPhones } from "@/modules/members/coherence";
import { fullAddress } from "./address";
import { roleCode } from "./permission-labels";

/*
 * Administration, as in SLM App v7.5: Comptes, Rôles, Églises, Paramètres.
 * Every write goes through row-level security: who may give which role, edit
 * which role, or change a local church is decided by the database.
 */

const validId = (id: unknown): id is string => typeof id === "string" && UUID_SCHEMA.safeParse(id).success;
const uuid = z.string().refine(validId, "optionInvalid");
const optionalText = (max: number) => z.string().trim().max(max, "tooLong").default("").transform((value) => value || null);
const requiredText = (max: number) => z.string().trim().min(1, "required").max(max, "tooLong");
const optionalDate = z.string().trim().default("").refine((value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value), "dateInvalid").transform((value) => value || null);

type Context = Extract<Awaited<ReturnType<typeof staffContext>>, { ok: true }>;
type Run = { error: { code?: string; message?: string } | null; data?: unknown };

async function write<S extends z.ZodType>(schema: S | null, formData: FormData | null, run: (context: Context, values: z.infer<S>) => PromiseLike<Run> | Run): Promise<ActionResult> {
  const parsed = schema && formData ? schema.safeParse(readForm(formData)) : null;
  if (parsed && !parsed.success) return fail("invalid", fieldErrors(parsed.error));
  const context = await staffContext();
  if (!context.ok) return context.result;
  const { error, data } = await run(context, (parsed?.data ?? {}) as z.infer<S>);
  if (error) return failure(error);
  refresh();
  return { ok: true, id: typeof data === "string" ? data : "ok" };
}

// Comptes -----------------------------------------------------------------------------------------

const grantSchema = z.object({
  profile_id: uuid,
  role_id: uuid,
  scope: z.string().refine((value) => value === "organization" || validId(value), "optionInvalid"),
  ministry_id: z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null),
});

/**
 * Gives a role to an account that already exists: no invitation, no email.
 * A department leader or team member is also placed in the department chosen
 * (leader, or volunteer), on the person record linked to the account.
 */
export async function grantRoleToAccount(formData: FormData): Promise<ActionResult> {
  return write(grantSchema, formData, async (context, values) => {
    if (values.profile_id === context.userId) return { error: { code: "42501", message: "own account" } };
    const branch = values.scope === "organization" ? null : values.scope;
    if (values.ministry_id) {
      const role = await context.supabase.from("roles").select("code").eq("id", values.role_id).maybeSingle();
      const place = role.data?.code === "department_leader" ? "leader" : role.data?.code === "team_member" ? "volunteer" : null;
      if (place) {
        const person = await context.supabase.from("persons").select("id").eq("organization_id", context.organizationId).eq("profile_id", values.profile_id).is("archived_at", null).limit(1).maybeSingle();
        if (person.error) return { error: person.error };
        if (!person.data) return { error: { code: "P0001", message: "no person record" } };
        const placed = await context.supabase.rpc("ministry_set_member", { p_ministry: values.ministry_id, p_person: person.data.id, p_role: place });
        if (placed.error) return { error: placed.error };
      }
    }
    return context.supabase
      .from("role_assignments")
      .insert({
        organization_id: context.organizationId,
        profile_id: values.profile_id,
        role_id: values.role_id,
        scope_type: branch ? "branch" : "organization",
        branch_id: branch,
        granted_by: context.userId,
      })
      .select("id")
      .single()
      .then(({ data, error }) => ({ error, data: data?.id }));
  });
}

// Rôles -------------------------------------------------------------------------------------------

const roleSchema = z.object({
  name: requiredText(80),
  scope: z.enum(["organization", "branch"], "optionInvalid"),
});

function chosenPermissions(formData: FormData): string[] {
  return [...new Set(formData.getAll("permission").filter((value): value is string => typeof value === "string" && /^[a-z_]+(\.[a-z_]+)+$/.test(value)))];
}

/** Creates one of the church's own roles with the permissions ticked (only those the creator holds). */
export async function createRole(formData: FormData): Promise<ActionResult> {
  const permissions = chosenPermissions(formData);
  if (permissions.length === 0) return fail("invalid", { permission: "required" });
  return write(roleSchema, formData, async (context, values) => {
    const suffix = Math.random().toString(36).slice(2, 6);
    const created = await context.supabase
      .from("roles")
      .insert({ organization_id: context.organizationId, code: `${roleCode(values.name)}_${suffix}`, name: { fr: values.name, en: values.name }, is_system: false, max_scope: values.scope })
      .select("id")
      .single();
    if (created.error) return { error: created.error };
    const granted = await context.supabase
      .from("role_permissions")
      .insert(permissions.map((code) => ({ role_id: created.data.id, organization_id: context.organizationId, permission_code: code })));
    if (granted.error) {
      // The role stays unusable rather than half made: archive it.
      await context.supabase.from("roles").update({ archived_at: new Date().toISOString() }).eq("id", created.data.id);
      return { error: granted.error };
    }
    return { error: null, data: created.data.id };
  });
}

/** Renames one of the church's own roles and sets its permissions to those ticked. */
export async function updateRole(roleId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(roleId)) return fail("invalid");
  const permissions = chosenPermissions(formData);
  if (permissions.length === 0) return fail("invalid", { permission: "required" });
  return write(roleSchema.pick({ name: true }), formData, async (context, values) => {
    const renamed = await context.supabase
      .from("roles")
      .update({ name: { fr: values.name, en: values.name } })
      .eq("id", roleId)
      .eq("organization_id", context.organizationId)
      .eq("is_system", false)
      .select("id")
      .maybeSingle();
    if (renamed.error) return { error: renamed.error };
    if (!renamed.data) return { error: { code: "42501" } };
    const current = await context.supabase.from("role_permissions").select("permission_code").eq("role_id", roleId);
    if (current.error) return { error: current.error };
    const had = new Set((current.data ?? []).map((row) => row.permission_code));
    const add = permissions.filter((code) => !had.has(code));
    const remove = [...had].filter((code) => !permissions.includes(code));
    if (add.length) {
      const added = await context.supabase.from("role_permissions").insert(add.map((code) => ({ role_id: roleId, organization_id: context.organizationId, permission_code: code })));
      if (added.error) return { error: added.error };
    }
    if (remove.length) {
      const removed = await context.supabase.from("role_permissions").delete().eq("role_id", roleId).in("permission_code", remove);
      if (removed.error) return { error: removed.error };
    }
    return { error: null, data: roleId };
  });
}

/** Archives one of the church's own roles; the history of who held it is kept. */
export async function archiveRole(roleId: string): Promise<ActionResult> {
  if (!validId(roleId)) return fail("invalid");
  return write(null, null, (context) =>
    context.supabase
      .from("roles")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", roleId)
      .eq("organization_id", context.organizationId)
      .eq("is_system", false)
      .select("id")
      .maybeSingle()
      .then(({ data, error }) => (error ? { error } : data ? { error: null, data: data.id } : { error: { code: "42501" } })),
  );
}

// Églises -----------------------------------------------------------------------------------------

const branchSchema = z.object({
  name: requiredText(120),
  code: z.string().trim().min(1, "required").max(20, "tooLong").regex(/^[A-Za-z0-9_-]+$/, "optionInvalid"),
  status: z.enum(["active", "inactive"], "optionInvalid").default("active"),
  phone: optionalText(40),
  email: optionalText(200),
  pastor_name: optionalText(120),
  location: optionalText(200),
  address: optionalText(500),
  founded_on: optionalDate,
  addr_number: optionalText(20),
  addr_avenue: optionalText(120),
  addr_quarter: optionalText(120),
  addr_commune: optionalText(120),
  addr_city: optionalText(120),
  addr_country: z.string().trim().default("").refine((value) => value === "" || /^[A-Z]{2}$/.test(value), "optionInvalid").transform((value) => value || null),
});

/** Checks the telephone for its country, then writes the full address from its parts when they are given. */
async function writeBranch(formData: FormData, run: (context: Context, values: z.infer<typeof branchSchema>) => PromiseLike<Run>): Promise<ActionResult> {
  const { form, problems } = joinPhones(readForm(formData));
  if (Object.keys(problems).length > 0) return fail("invalid", problems);
  const checked = new FormData();
  for (const [key, value] of Object.entries(form)) checked.set(key, value);
  return write(branchSchema, checked, (context, values) => run(context, { ...values, address: fullAddress(values) ?? values.address }));
}

/** Adds a local church (an extension of the headquarters). */
export async function createBranch(formData: FormData): Promise<ActionResult> {
  return writeBranch(formData, (context, values) =>
    context.supabase
      .from("branches")
      .insert({ ...values, organization_id: context.organizationId, is_headquarters: false })
      .select("id")
      .single()
      .then(({ data, error }) => ({ error, data: data?.id })),
  );
}

/** Updates a local church's details. */
export async function updateBranch(branchId: string, formData: FormData): Promise<ActionResult> {
  if (!validId(branchId)) return fail("invalid");
  return writeBranch(formData, (context, values) =>
    context.supabase
      .from("branches")
      .update(values)
      .eq("id", branchId)
      .eq("organization_id", context.organizationId)
      .select("id")
      .maybeSingle()
      .then(({ data, error }) => (error ? { error } : data ? { error: null, data: data.id } : { error: { code: "42501" } })),
  );
}

// Paramètres --------------------------------------------------------------------------------------

const organizationSchema = z.object({
  name: requiredText(160),
  default_locale: z.enum(["fr", "en"], "optionInvalid"),
  timezone: z.string().trim().min(1, "required").max(60, "tooLong").regex(/^[A-Za-z_]+\/[A-Za-z_\-]+$/, "optionInvalid"),
});

/** The church's name, language and time zone. */
export async function updateOrganization(formData: FormData): Promise<ActionResult> {
  return write(organizationSchema, formData, (context, values) =>
    context.supabase
      .from("organizations")
      .update(values)
      .eq("id", context.organizationId)
      .select("id")
      .maybeSingle()
      .then(({ data, error }) => (error ? { error } : data ? { error: null, data: data.id } : { error: { code: "42501" } })),
  );
}

const pastorSchema = z.object({
  name: requiredText(120),
  branch_id: z.string().default("").refine((value) => value === "" || validId(value), "optionInvalid").transform((value) => value || null),
});

/** Adds a pastor to the list the interview form offers. */
export async function addPastor(formData: FormData): Promise<ActionResult> {
  return write(pastorSchema, formData, (context, values) =>
    context.supabase
      .from("church_pastors")
      .insert({ ...values, organization_id: context.organizationId })
      .select("id")
      .single()
      .then(({ data, error }) => ({ error, data: data?.id })),
  );
}

/** Takes a pastor off the list; interviews already written keep the name. */
export async function removePastor(pastorId: string): Promise<ActionResult> {
  if (!validId(pastorId)) return fail("invalid");
  return write(null, null, (context) =>
    context.supabase
      .from("church_pastors")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", pastorId)
      .eq("organization_id", context.organizationId)
      .select("id")
      .maybeSingle()
      .then(({ data, error }) => (error ? { error } : data ? { error: null, data: data.id } : { error: { code: "42501" } })),
  );
}
