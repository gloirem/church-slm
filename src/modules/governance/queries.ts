import "server-only";
import { showPhone } from "@/modules/auth/phone";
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
  const [register, roles, byPhone] = await Promise.all([
    access.supabase.rpc("gov_access_register", { p_organization_id: access.organizationId }),
    access.supabase.rpc("gov_grantable_roles", { p_organization_id: access.organizationId }),
    access.supabase.from("invitations").select("id, phone").eq("organization_id", access.organizationId).eq("status", "pending").not("phone", "is", null),
  ]);
  if (register.error) {
    console.error("[governance]", register.error.code, register.error.message);
    return null;
  }
  if (roles.error) console.error("[governance]", roles.error.code, roles.error.message);
  const data = obj(register.data);
  return {
    /** The roles could not be worked out: screens say so instead of hiding the invitation form. */
    grantableFailed: Boolean(roles.error),
    assignments: arr(data.assignments) as unknown as Assignment[],
    // An invitation sent to a telephone shows the number, never its internal address.
    invitations: (arr(data.invitations) as unknown as PendingInvitation[]).map((row) => {
      const phone = byPhone.data?.find((item) => item.id === row.id)?.phone;
      return phone ? { ...row, email: showPhone(phone) } : row;
    }),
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

// Governance documents and meetings ---------------------------------------------------------------

export interface GovDocument {
  id: string;
  reference: string;
  branch_id: string | null;
  kind: string;
  title: string;
  description: string | null;
  access_level: string;
  status: string;
  current_version: number | null;
  effective_on: string | null;
  review_on: string | null;
  expires_on: string | null;
  owner_name: string | null;
  updated_at: string;
}
export interface GovVersion {
  id: string;
  version: number;
  note: string | null;
  body: string | null;
  storage_path: string | null;
  file_name: string | null;
  size_bytes: number | null;
  status: string;
  author_profile_id: string | null;
  author_name: string;
  approved_at: string | null;
  approved_by_name: string | null;
  created_at: string;
}
const DOC_COLUMNS = "id, reference, branch_id, kind, title, description, access_level, status, current_version, effective_on, review_on, expires_on, owner_name, updated_at";
const VERSION_COLUMNS = "id, version, note, body, storage_path, file_name, size_bytes, status, author_profile_id, author_name, approved_at, approved_by_name, created_at";

/** The register of governance documents the reader may see, and, when one is chosen, its versions and named readers. */
export async function loadDocuments(access: MembersAccess, documentId: string | null) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [docs, versions, readers, staff, drafts] = await Promise.all([
    supabase.from("gov_documents").select(DOC_COLUMNS).eq("organization_id", organizationId).order("kind").order("title").limit(500),
    documentId ? supabase.from("gov_document_versions").select(VERSION_COLUMNS).eq("document_id", documentId).order("version", { ascending: false }) : Promise.resolve({ data: [] }),
    documentId ? supabase.from("gov_document_readers").select("profile_id").eq("document_id", documentId) : Promise.resolve({ data: [] }),
    documentId && access.can("governance.manage") ? supabase.rpc("gov_access_register", { p_organization_id: organizationId }) : Promise.resolve({ data: null }),
    supabase.from("gov_document_versions").select("document_id").eq("organization_id", organizationId).eq("status", "draft").limit(500),
  ]);
  if (docs.error) {
    console.error("[governance]", docs.error.code, docs.error.message);
    return null;
  }
  const rows = (docs.data ?? []) as GovDocument[];
  const people = new Map<string, string>();
  for (const row of arr(obj(staff.data).assignments)) {
    const id = String(row.profile_id ?? "");
    if (id && !people.has(id)) people.set(id, String(row.name ?? row.email ?? ""));
  }
  return {
    documents: rows,
    withDraft: new Set((drafts.data ?? []).map((row) => row.document_id as string)),
    selected: documentId ? (rows.find((row) => row.id === documentId) ?? null) : null,
    versions: (versions.data ?? []) as GovVersion[],
    readers: (readers.data ?? []).map((row) => row.profile_id as string),
    staff: [...people.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export interface GovMeeting {
  id: string;
  branch_id: string | null;
  body: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  online_link: string | null;
  confidential: boolean;
  quorum: number | null;
  status: string;
  cancel_reason: string | null;
  minutes: string | null;
  minutes_status: string;
  minutes_by: string | null;
  minutes_by_name: string | null;
  minutes_approved_at: string | null;
  minutes_approved_by_name: string | null;
  organiser_name: string | null;
}
const MEETING_COLUMNS =
  "id, branch_id, body, title, starts_at, ends_at, location, online_link, confidential, quorum, status, cancel_reason, minutes, minutes_status, minutes_by, minutes_by_name, minutes_approved_at, minutes_approved_by_name, organiser_name";

/** Meetings the reader may see and, when one is chosen, its invitees, agenda, resolutions and actions. */
export async function loadMeetings(access: MembersAccess, meetingId: string | null) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [meetings, invitees, agenda, resolutions, actions, people] = await Promise.all([
    supabase.from("gov_meetings").select(MEETING_COLUMNS).eq("organization_id", organizationId).order("starts_at", { ascending: false }).limit(300),
    meetingId ? supabase.from("gov_meeting_invitees").select("id, person_id, role, answer, attendance").eq("meeting_id", meetingId) : Promise.resolve({ data: [] }),
    meetingId ? supabase.from("gov_agenda_items").select("id, position, title, presenter, notes").eq("meeting_id", meetingId).order("position") : Promise.resolve({ data: [] }),
    meetingId ? supabase.from("gov_resolutions").select("id, number, title, text, votes_for, votes_against, votes_abstain, outcome, recorded_by_name").eq("meeting_id", meetingId).order("number") : Promise.resolve({ data: [] }),
    supabase.from("gov_actions").select("id, meeting_id, resolution_id, title, person_id, due_on, status, done_note, done_at, done_by_name").eq("organization_id", organizationId).order("due_on", { ascending: true, nullsFirst: false }).limit(500),
    meetingId && access.can("governance.manage")
      ? supabase.from("persons").select("id, first_name, last_name").eq("organization_id", organizationId).is("archived_at", null).order("last_name").limit(2000)
      : Promise.resolve({ data: [] as { id: string; first_name: string; last_name: string }[] }),
  ]);
  if (meetings.error) {
    console.error("[governance]", meetings.error.code, meetings.error.message);
    return null;
  }
  const rows = (meetings.data ?? []) as GovMeeting[];
  const inviteeRows = (invitees.data ?? []) as { id: string; person_id: string; role: string; answer: string; attendance: string | null }[];
  const actionRows = (actions.data ?? []) as { id: string; meeting_id: string; resolution_id: string | null; title: string; person_id: string | null; due_on: string | null; status: string; done_note: string | null; done_at: string | null; done_by_name: string | null }[];
  const ids = [...new Set([...inviteeRows.map((row) => row.person_id), ...actionRows.map((row) => row.person_id).filter((id): id is string => Boolean(id))])];
  const { data: named } = ids.length ? await supabase.from("persons").select("id, first_name, last_name").in("id", ids) : { data: [] };
  const names = new Map((named ?? []).map((row) => [row.id, `${row.first_name} ${row.last_name}`]));
  return {
    meetings: rows,
    selected: meetingId ? (rows.find((row) => row.id === meetingId) ?? null) : null,
    invitees: inviteeRows.map((row) => ({ ...row, name: names.get(row.person_id) ?? "—" })),
    agenda: (agenda.data ?? []) as { id: string; position: number; title: string; presenter: string | null; notes: string | null }[],
    resolutions: (resolutions.data ?? []) as { id: string; number: string; title: string; text: string; votes_for: number | null; votes_against: number | null; votes_abstain: number | null; outcome: string; recorded_by_name: string }[],
    actions: actionRows.map((row) => ({ ...row, name: row.person_id ? (names.get(row.person_id) ?? "—") : null })),
    people: (people.data ?? []).map((row) => ({ id: row.id, name: `${row.first_name} ${row.last_name}` })),
  };
}

export interface MyMeeting {
  id: string;
  title: string;
  body: string;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  online_link: string | null;
  status: string;
  cancel_reason: string | null;
  role: string;
  answer: string;
  attendance: string | null;
  agenda: { title: string; presenter: string | null }[];
  minutes: string | null;
  minutes_approved_at: string | null;
  resolutions: { number: string; title: string; text: string; outcome: string }[];
}
/** The signed-in person's meetings and actions. */
export async function loadMyMeetings(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const { data, error } = await access.supabase.rpc("gov_my_meetings", { p_organization_id: access.organizationId });
  if (error) return null;
  const value = obj(data);
  return {
    meetings: arr(value.meetings) as unknown as MyMeeting[],
    actions: arr(value.actions) as unknown as { id: string; title: string; due_on: string | null; status: string; meeting: string }[],
  };
}

// Compliance, risks and assets ---------------------------------------------------------------------

type Supabase2 = NonNullable<MembersAccess["supabase"]>;
async function peopleOf(supabase: Supabase2, organizationId: string) {
  const { data } = await supabase.from("persons").select("id, first_name, last_name").eq("organization_id", organizationId).is("archived_at", null).order("last_name").limit(2000);
  return (data ?? []).map((row) => ({ id: row.id, name: `${row.first_name} ${row.last_name}` }));
}

export interface ComplianceItem {
  id: string; branch_id: string | null; jurisdiction: string | null; area: string; title: string; requirement: string | null; authority: string | null;
  legal_reference: string | null; frequency: string; owner_person_id: string | null; next_due_on: string | null; last_done_on: string | null; status: string; document_id: string | null;
}
export async function loadCompliance(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [overview, items, checks, retention, reviews, controls, docs, people, settings] = await Promise.all([
    supabase.rpc("gov_compliance_overview", { p_organization_id: organizationId }),
    supabase.from("gov_compliance_items").select("id, branch_id, jurisdiction, area, title, requirement, authority, legal_reference, frequency, owner_person_id, next_due_on, last_done_on, status, document_id").eq("organization_id", organizationId).order("next_due_on", { ascending: true, nullsFirst: false }),
    supabase.from("gov_compliance_checks").select("id, item_id, document_id, done_on, result, note, by_name").eq("organization_id", organizationId).order("done_on", { ascending: false }).limit(40),
    supabase.from("gov_retention_rules").select("id, data_category, description, keep_years, keep_rule, after_period, basis").eq("organization_id", organizationId).order("data_category"),
    access.can("access.view") ? supabase.from("gov_access_reviews").select("id, reviewed_at, by_name, assignments, removed, note").eq("organization_id", organizationId).order("reviewed_at", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    supabase.rpc("gov_approval_controls", { p_organization_id: organizationId }),
    supabase.from("gov_documents").select("id, reference, title, status, review_on, expires_on").eq("organization_id", organizationId).neq("status", "archived").order("title"),
    peopleOf(supabase, organizationId),
    supabase.from("gov_settings").select("jurisdiction, access_review_months, alert_days").eq("organization_id", organizationId).maybeSingle(),
  ]);
  if (overview.error) {
    console.error("[governance]", overview.error.code, overview.error.message);
    return null;
  }
  return {
    overview: obj(overview.data),
    items: (items.data ?? []) as ComplianceItem[],
    checks: (checks.data ?? []) as { id: string; item_id: string | null; document_id: string | null; done_on: string; result: string; note: string | null; by_name: string }[],
    retention: (retention.data ?? []) as { id: string; data_category: string; description: string | null; keep_years: number | null; keep_rule: string | null; after_period: string; basis: string | null }[],
    reviews: (reviews.data ?? []) as { id: string; reviewed_at: string; by_name: string; assignments: number; removed: number; note: string | null }[],
    controls: arr(controls.data) as unknown as { permission: string; roles: unknown[]; holders: number }[],
    documents: (docs.data ?? []) as { id: string; reference: string; title: string; status: string; review_on: string | null; expires_on: string | null }[],
    people,
    settings: settings.data as { jurisdiction: string | null; access_review_months: number; alert_days: number } | null,
  };
}

export interface Risk {
  id: string; branch_id: string | null; reference: string; title: string; description: string | null; category: string; likelihood: number; impact: number; score: number;
  mitigation: string | null; owner_person_id: string | null; review_on: string | null; status: string;
}
export async function loadRisks(access: MembersAccess, riskId: string | null) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [risks, reviews, people] = await Promise.all([
    supabase.from("gov_risks").select("id, branch_id, reference, title, description, category, likelihood, impact, score, mitigation, owner_person_id, review_on, status").eq("organization_id", organizationId).order("score", { ascending: false }),
    riskId ? supabase.from("gov_risk_reviews").select("id, reviewed_on, likelihood, impact, status, note, by_name").eq("risk_id", riskId).order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    peopleOf(supabase, organizationId),
  ]);
  if (risks.error) {
    console.error("[governance]", risks.error.code, risks.error.message);
    return null;
  }
  const rows = (risks.data ?? []) as Risk[];
  return {
    risks: rows,
    selected: riskId ? (rows.find((row) => row.id === riskId) ?? null) : null,
    reviews: (reviews.data ?? []) as { id: string; reviewed_on: string; likelihood: number; impact: number; status: string; note: string | null; by_name: string }[],
    people,
  };
}

export interface Asset {
  id: string; branch_id: string | null; reference: string; category: string; name: string; description: string | null; location: string | null; ownership: string;
  title_reference: string | null; acquired_on: string | null; value: number | null; currency: "USD" | "CDF" | null; valued_on: string | null; insurance_expires_on: string | null;
  condition: string; status: string; responsible_person_id: string | null; resource_id: string | null; ownership_document_id: string | null; disposed_on: string | null;
}
export async function loadAssets(access: MembersAccess, assetId: string | null) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [assets, events, resources, people, docs] = await Promise.all([
    supabase.from("gov_assets").select("id, branch_id, reference, category, name, description, location, ownership, title_reference, acquired_on, value, currency, valued_on, insurance_expires_on, condition, status, responsible_person_id, resource_id, ownership_document_id, disposed_on").eq("organization_id", organizationId).order("reference"),
    assetId ? supabase.from("gov_asset_events").select("id, kind, occurred_on, description, cost, currency, by_name").eq("asset_id", assetId).order("occurred_on", { ascending: false }) : Promise.resolve({ data: [] }),
    supabase.from("resources").select("id, name, kind, branch_id").eq("organization_id", organizationId).is("archived_at", null).order("name"),
    peopleOf(supabase, organizationId),
    supabase.from("gov_documents").select("id, reference, title").eq("organization_id", organizationId).neq("status", "archived").order("title"),
  ]);
  if (assets.error) {
    console.error("[governance]", assets.error.code, assets.error.message);
    return null;
  }
  const rows = ((assets.data ?? []) as Asset[]).map((row) => ({ ...row, value: row.value === null ? null : Number(row.value) }));
  const selected = assetId ? (rows.find((row) => row.id === assetId) ?? null) : null;
  const { data: maintenance } = selected?.resource_id
    ? await supabase.from("maintenance_records").select("id, description, due_on, done_on, condition_after").eq("resource_id", selected.resource_id).order("due_on", { ascending: false }).limit(30)
    : { data: [] };
  return {
    assets: rows,
    selected,
    events: ((events.data ?? []) as { id: string; kind: string; occurred_on: string; description: string; cost: number | null; currency: "USD" | "CDF" | null; by_name: string }[]).map((row) => ({ ...row, cost: row.cost === null ? null : Number(row.cost) })),
    maintenance: (maintenance ?? []) as { id: string; description: string; due_on: string | null; done_on: string | null; condition_after: string | null }[],
    resources: (resources.data ?? []) as { id: string; name: string; kind: string; branch_id: string }[],
    people,
    documents: (docs.data ?? []) as { id: string; reference: string; title: string }[],
  };
}

// Analytics and the report builder ------------------------------------------------------------------

export async function loadDashboardMore(access: MembersAccess, branchId: string | null, from: string, to: string) {
  if (!access.supabase || !access.organizationId) return {};
  const { data } = await access.supabase.rpc("gov_dashboard_more", { p_organization_id: access.organizationId, p_branch_id: branchId, p_from: from, p_to: to });
  return obj(data);
}

export interface AnalyticsResult {
  metric: string;
  access: boolean;
  grain: string;
  group: string;
  average: boolean;
  rows: { period: string; group_id: string | null; group_name: string | null; value: number; facts: number }[];
  total: number;
  previous_total: number;
  last_year_total: number;
  previous: { from: string; to: string };
  last_year: { from: string; to: string };
}
export async function runAnalytics(access: MembersAccess, q: { metric: string; grain: string; from: string; to: string; group: string; branchId: string | null; ministryId: string | null }) {
  if (!access.supabase || !access.organizationId) return null;
  const { data, error } = await access.supabase.rpc("gov_analytics", {
    p_organization_id: access.organizationId, p_metric: q.metric, p_grain: q.grain, p_from: q.from, p_to: q.to, p_group: q.group, p_branch_id: q.branchId, p_ministry_id: q.ministryId,
  });
  if (error) {
    console.error("[governance]", error.code, error.message);
    return null;
  }
  const value = obj(data);
  return {
    ...value,
    rows: arr(value.rows).map((row) => ({ ...row, value: Number(row.value ?? 0), facts: Number(row.facts ?? 0) })),
    total: Number(value.total ?? 0), previous_total: Number(value.previous_total ?? 0), last_year_total: Number(value.last_year_total ?? 0),
  } as unknown as AnalyticsResult;
}

export interface SavedReport {
  id: string; name: string; description: string | null; metrics: string[]; grain: string; period: string; date_from: string | null; date_to: string | null;
  group_by: string; branch_id: string | null; ministry_id: string | null; shared: boolean; schedule: string; owner_profile_id: string; owner_name: string; last_sent_at: string | null;
}
export async function loadReports(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const [reports, ministries] = await Promise.all([
    access.supabase.from("gov_reports").select("id, name, description, metrics, grain, period, date_from, date_to, group_by, branch_id, ministry_id, shared, schedule, owner_profile_id, owner_name, last_sent_at").eq("organization_id", access.organizationId).order("name"),
    access.supabase.from("ministries").select("id, name").eq("organization_id", access.organizationId).eq("status", "active").order("name"),
  ]);
  if (reports.error) {
    console.error("[governance]", reports.error.code, reports.error.message);
    return null;
  }
  return { reports: (reports.data ?? []) as SavedReport[], ministries: (ministries.data ?? []) as { id: string; name: string }[] };
}
