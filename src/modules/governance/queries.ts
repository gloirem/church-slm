import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { AuditArea, DpKind, DpStatus } from "./model";

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {});
const arr = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);

/** The leadership dashboard for a period and, optionally, one local church. */
export async function loadDashboard(access: MembersAccess, branchId: string | null, from: string, to: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { data, error } = await access.supabase.rpc("gov_dashboard", { p_organization_id: access.organizationId, p_branch_id: branchId, p_from: from, p_to: to });
  if (error) {
    console.error("[governance]", error.code, error.message);
    return null;
  }
  return obj(data);
}

export interface Assignment {
  id: string;
  name: string | null;
  email: string | null;
  last_seen_at: string | null;
  role_code: string;
  role_name: unknown;
  scope_type: string;
  branch_name: string | null;
  valid_from: string;
  granted_by: string | null;
  is_me: boolean;
  can_revoke: boolean;
}
export interface PendingInvitation {
  id: string;
  email: string;
  role_name: unknown;
  scope_type: string;
  branch_name: string | null;
  expires_at: string;
  invited_by: string | null;
}
export interface EndedAssignment {
  id: string;
  name: string | null;
  role_name: unknown;
  scope_type: string;
  branch_name: string | null;
  ended_at: string;
  ended_by: string | null;
}
export interface GrantableRole {
  id: string;
  code: string;
  name: unknown;
  organization: boolean;
  branches: string[];
}

/** Who holds which role, the open invitations, recent removals, and the roles the reader may hand out. */
export async function loadAccess(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const [register, roles] = await Promise.all([
    access.supabase.rpc("gov_access_register", { p_organization_id: access.organizationId }),
    access.supabase.rpc("gov_grantable_roles", { p_organization_id: access.organizationId }),
  ]);
  if (register.error) {
    console.error("[governance]", register.error.code, register.error.message);
    return null;
  }
  const data = obj(register.data);
  return {
    assignments: arr(data.assignments) as unknown as Assignment[],
    invitations: arr(data.invitations) as unknown as PendingInvitation[],
    ended: arr(data.ended) as unknown as EndedAssignment[],
    membersWithAccess: Number(data.members_with_access ?? 0),
    grantable: arr(roles.data) as unknown as GrantableRole[],
  };
}

export interface AuditRow {
  id: string;
  occurred_at: string;
  action: "INSERT" | "UPDATE" | "DELETE";
  table_name: string;
  area: AuditArea;
  row_id: string | null;
  changed_columns: string[] | null;
  hidden: boolean;
  old_values: Json | null;
  new_values: Json | null;
  actor_name: string | null;
}

/** One page of the audit trail and, on the first page, the access events. */
export async function loadAudit(access: MembersAccess, filters: { area: AuditArea | null; actor: string | null; from: string; to: string; page: number }) {
  if (!access.supabase || !access.organizationId) return null;
  const [trail, events] = await Promise.all([
    access.supabase.rpc("gov_audit", {
      p_organization_id: access.organizationId, p_area: filters.area, p_actor: filters.actor, p_from: filters.from, p_to: filters.to, p_page: filters.page,
    }),
    access.supabase.rpc("gov_access_events", { p_organization_id: access.organizationId, p_page: 1 }),
  ]);
  if (trail.error) {
    console.error("[governance]", trail.error.code, trail.error.message);
    return null;
  }
  const data = obj(trail.data);
  const ev = obj(events.data);
  return {
    total: Number(data.total ?? 0),
    page: Number(data.page ?? 1),
    rows: arr(data.rows) as unknown as AuditRow[],
    actors: arr(data.actors) as unknown as { id: string; name: string }[],
    accessEvents: arr(ev.rows) as unknown as { id: string; event: string; occurred_at: string; name: string | null; detail: Json | null }[],
  };
}

export interface DpRequest {
  id: string;
  number: string;
  person_id: string | null;
  requester_name: string;
  contact: string | null;
  kind: DpKind;
  details: string | null;
  channel: string;
  received_on: string;
  due_on: string;
  status: DpStatus;
  identity_checked_at: string | null;
  identity_checked_by_name: string | null;
  identity_method: string | null;
  outcome: string | null;
  refusal_reason: string | null;
  decided_at: string | null;
  decided_by_name: string | null;
  export_count: number;
  recorded_by_name: string | null;
}
const DP_COLUMNS =
  "id, number, person_id, requester_name, contact, kind, details, channel, received_on, due_on, status, identity_checked_at, identity_checked_by_name, identity_method, outcome, refusal_reason, decided_at, decided_by_name, export_count, recorded_by_name";

/** The register of data-protection requests and, when one is chosen, its history. */
export async function loadPrivacy(access: MembersAccess, requestId: string | null) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [list, events, people] = await Promise.all([
    supabase.from("gov_dp_requests").select(DP_COLUMNS).eq("organization_id", organizationId).order("received_on", { ascending: false }).order("number", { ascending: false }).limit(300),
    requestId ? supabase.from("gov_dp_events").select("id, action, note, by_name, occurred_at").eq("request_id", requestId).order("occurred_at") : Promise.resolve({ data: [] }),
    supabase.from("persons").select("id, first_name, last_name").eq("organization_id", organizationId).is("archived_at", null).order("last_name").limit(2000),
  ]);
  if (list.error) {
    console.error("[governance]", list.error.code, list.error.message);
    return null;
  }
  const requests = (list.data ?? []) as DpRequest[];
  return {
    requests,
    selected: requestId ? (requests.find((row) => row.id === requestId) ?? null) : null,
    events: (events.data ?? []) as { id: string; action: string; note: string | null; by_name: string; occurred_at: string }[],
    people: (people.data ?? []).map((row) => ({ id: row.id, name: `${row.first_name} ${row.last_name}` })),
  };
}

export interface MyDpRequest {
  id: string;
  number: string;
  kind: DpKind;
  details: string | null;
  status: DpStatus;
  received_on: string;
  due_on: string;
  outcome: string | null;
  refusal_reason: string | null;
  decided_at: string | null;
}

/** The signed-in person's own requests. */
export async function loadMyRequests(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const [mine, me] = await Promise.all([
    access.supabase.rpc("gov_my_dp_requests", { p_organization_id: access.organizationId }),
    access.userId
      ? access.supabase.from("persons").select("id").eq("organization_id", access.organizationId).eq("profile_id", access.userId).is("archived_at", null).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (mine.error) return null;
  return { requests: arr(mine.data) as unknown as MyDpRequest[], hasRecord: Boolean(me.data) };
}
