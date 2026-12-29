import "server-only";
import type { MembersAccess } from "./access";
import { DASHBOARD_PERIODS, displayName, FIELD_TYPES, type FieldDefinition, type FieldType } from "./model";
import { myPermissions } from "@/services/supabase/lookups";

const labelOf = (label: unknown, locale: string): string => {
  const texts = (label && typeof label === "object" ? label : {}) as Record<string, unknown>;
  const chosen = texts[locale] || texts.fr;
  return typeof chosen === "string" ? chosen : "";
};

/** Extra fields of the church, in display order. */
export async function loadFieldDefinitions(access: MembersAccess, locale: string, withArchived = false): Promise<FieldDefinition[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("person_field_definitions")
    .select("id, key, label, field_type, options, archived_at")
    .eq("organization_id", access.organizationId)
    .order("sort_order")
    .order("created_at");
  return (data ?? [])
    .filter((row) => withArchived || row.archived_at === null)
    .map((row) => ({
      id: row.id,
      key: row.key,
      label: labelOf(row.label, locale),
      type: (FIELD_TYPES as readonly string[]).includes(row.field_type) ? (row.field_type as FieldType) : "text",
      options: Array.isArray(row.options) ? row.options.filter((option): option is string => typeof option === "string") : [],
      archived: row.archived_at !== null,
    }));
}

/** May the reader define extra fields (settings.manage for the whole church)? */
export async function canManageFields(access: MembersAccess): Promise<boolean> {
  if (!access.supabase || !access.organizationId) return false;
  const { data } = await myPermissions(access.organizationId);
  return (data ?? []).some((grant) => grant.permission_code === "settings.manage" && grant.scope_type === "organization");
}

/** May the reader export (persons.export anywhere in the church)? The database decides which branches. */
export async function canExport(access: MembersAccess): Promise<boolean> {
  if (!access.supabase || !access.organizationId) return false;
  const { data } = await myPermissions(access.organizationId);
  return (data ?? []).some((grant) => grant.permission_code === "persons.export");
}

export async function loadBaptism(access: MembersAccess, personId: string) {
  if (!access.supabase) return null;
  const { data } = await access.supabase
    .from("baptisms")
    .select("id, baptized_on, place, officiant, certificate_number, note")
    .eq("person_id", personId)
    .is("archived_at", null)
    .maybeSingle();
  return data;
}

/** Pending applications in the reader's scope, oldest first, with the person's name. */
export async function loadApplications(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return { rows: [], failed: false };
  const { data, error } = await access.supabase
    .from("membership_applications")
    .select("id, person_id, branch_id, applied_on, note")
    .eq("organization_id", access.organizationId)
    .eq("status", "pending")
    .order("applied_on")
    .limit(100);
  if (error) {
    console.error("[applications]", error.code, error.message);
    return { rows: [], failed: true };
  }
  const ids = (data ?? []).map((row) => row.person_id);
  const { data: persons } = ids.length
    ? await access.supabase.from("persons").select("id, first_name, last_name, other_names, phone").in("id", ids)
    : { data: [] };
  const byId = new Map((persons ?? []).map((person) => [person.id, person]));
  return {
    failed: false,
    rows: (data ?? []).map((row) => {
      const person = byId.get(row.person_id);
      return {
        id: row.id,
        appliedOn: row.applied_on,
        note: row.note,
        branchId: row.branch_id,
        name: person ? displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names }) : null,
        phone: person?.phone ?? null,
      };
    }),
  };
}

export interface WebsiteRequest {
  acknowledged_at: string | null;
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string | null;
  message: string | null;
  /** The rest of the member form, by name of field. */
  details: Record<string, string>;
  branch: string;
  sent_at: string;
  can_decide: boolean;
  matches: { person_id: string; name: string; phone: string | null; status: string | null }[];
}

/** Requests sent from the website, oldest first, with the records each person may already have. */
export async function loadRequests(access: MembersAccess): Promise<{ rows: WebsiteRequest[]; failed: boolean }> {
  if (!access.supabase || !access.organizationId) return { rows: [], failed: false };
  const { data, error } = await access.supabase.rpc("membership_requests_waiting", { p_organization_id: access.organizationId });
  if (error) {
    console.error("[membership requests]", error.code, error.message);
    return { rows: [], failed: true };
  }
  return { rows: (data ?? []) as unknown as WebsiteRequest[], failed: false };
}

/** The member just accepted, for the welcome message. */
export async function loadWelcome(access: MembersAccess, personId: string): Promise<{ name: string; first: string; phone: string | null; number: string; memberId: string } | null> {
  if (!access.supabase) return null;
  const { data } = await access.supabase.from("members").select("id, member_number, persons!inner(first_name, last_name, other_names, phone)").eq("person_id", personId).is("archived_at", null).maybeSingle();
  const person = data && (Array.isArray(data.persons) ? data.persons[0] : data.persons);
  if (!data || !person) return null;
  return { name: displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names }), first: person.first_name || person.last_name, phone: person.phone, number: data.member_number, memberId: data.id };
}

/** People who could apply: found by name or phone, not yet active members. */
export async function findApplicants(access: MembersAccess, search: string) {
  if (!access.supabase || !access.organizationId || search.length < 2) return [];
  const { data } = await access.supabase.rpc("search_persons", { p_organization_id: access.organizationId, p_search: search, p_limit: 10 });
  return (data ?? []).map((row) => ({
    personId: row.person_id,
    name: displayName({ firstName: row.first_name, lastName: row.last_name, otherNames: row.other_names }),
    phone: row.phone,
    type: row.person_type,
  }));
}

export const dashboardDays = (value: string | undefined): (typeof DASHBOARD_PERIODS)[number] =>
  DASHBOARD_PERIODS.find((days) => String(days) === value) ?? 90;

export async function loadDashboard(access: MembersAccess, days: number) {
  if (!access.supabase || !access.organizationId) return { rows: [], failed: false };
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const { data, error } = await access.supabase.rpc("people_dashboard", {
    p_organization_id: access.organizationId,
    p_from: from.toISOString().slice(0, 10),
    p_to: to.toISOString().slice(0, 10),
  });
  if (error) console.error("[dashboard]", error.code, error.message);
  return { rows: data ?? [], failed: Boolean(error) };
}
