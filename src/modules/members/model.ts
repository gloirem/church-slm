import type { IconName } from "@/components/ui/icon";
import type { Tone } from "@/components/ui/status-chip";

/** Same list as the database check on `members.status`. */
export const MEMBER_STATUSES = ["candidate", "active", "inactive", "moved", "deceased"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const isMemberStatus = (value: unknown): value is MemberStatus =>
  typeof value === "string" && (MEMBER_STATUSES as readonly string[]).includes(value);

/** Status is never colour alone: each one has an icon and a word. */
export const MEMBER_STATUS_STYLE: Record<MemberStatus, { tone: Tone; icon: IconName }> = {
  candidate: { tone: "info", icon: "clock" },
  active: { tone: "success", icon: "check" },
  inactive: { tone: "neutral", icon: "offline" },
  moved: { tone: "neutral", icon: "external" },
  deceased: { tone: "neutral", icon: "heart" },
};

export const GENDERS = ["female", "male"] as const;

/** Permissions the membership screens look at (module `people`). */
export const MEMBER_PERMISSIONS = [
  "persons.view",
  "persons.create",
  "persons.edit",
  "persons.archive",
  // Divisions 02 and 04 read their rights through the same access helper.
  "attendance.view",
  "attendance.record",
  "attendance.manage",
  "reading.manage",
  "reading.view",
  "reading.encourage",
  "services.plan",
  "children.checkin",
  "children.care",
  "facilities.view",
  "facilities.book",
  "facilities.manage",
  "tasks.manage",
  "care.prayer.manage",
  "care.cases.open",
  "care.cases.reassign",
  "care.interviews.all",
  "care.appointments.manage",
  "care.reception",
  "care.dashboard",
  "care.rules.manage",
  "discipleship.manage",
  "groups.manage",
  "planning.calendar",
  "planning.view",
  "planning.manage",
  "sermons.draft",
  "audit.view",
  "finance.view",
  "finance.enter",
  "finance.validate",
  "finance.manage", "finance.request", "finance.approve", "finance.authorize", "finance.giving",
  "logistics.manage",
  "direction.write",
  "ministries.view",
  "ministries.manage",
  "social.view",
  "social.approve",
  "social.manage",
  "social.treasury",
  "evangelism.view",
  "evangelism.manage",
  "evangelism.approve",
  "hr.view",
  "hr.manage",
  "hr.payroll",
  "hr.approve",
  "academy.view",
  "academy.manage",
  "academy.finance",
  "academy.certify",
  "comms.view",
  "comms.send",
  "comms.approve",
  "comms.manage",
  "events.view",
  "events.manage",
  "events.approve",
  "events.checkin",
  "access.view",
  "access.manage",
  "privacy.manage",
  "governance.view",
  "governance.manage",
  "governance.approve",
  "roles.manage",
  "structure.manage",
  "settings.view",
  "settings.manage",
  "organization.edit",
] as const;
export type MemberPermission = (typeof MEMBER_PERMISSIONS)[number];

export const PAGE_SIZE = 25;

export interface MemberListItem {
  memberId: string;
  personId: string;
  memberNumber: string;
  status: MemberStatus;
  branchId: string;
  branchName: string;
  firstName: string;
  lastName: string;
  otherNames: string | null;
  phone: string | null;
  email: string | null;
  joinedOn: string | null;
  archivedAt: string | null;
  /** As in 7.5: age, family and a few extra fields shown on the line. */
  dateOfBirth?: string | null;
  householdId?: string | null;
  householdName?: string | null;
  photoPath?: string | null;
  extra?: Record<string, string>;
  /** What the record still lacks: "gender", "phone", "born", "spouse", "children"… */
  missing?: string[];
}

export interface BranchOption {
  id: string;
  name: string;
}

/** Family name first, as on church registers: "KABILA Jean (Ilunga)". */
export function displayName(person: { firstName: string; lastName: string; otherNames?: string | null }): string {
  const base = `${person.lastName.toLocaleUpperCase("fr")} ${person.firstName}`;
  return person.otherNames ? `${base} (${person.otherNames})` : base;
}

export interface DirectoryQuery {
  search: string;
  status: MemberStatus | null;
  branchId: string | null;
  archived: boolean;
  /** Date of adhesion, from / to (YYYY-MM-DD). */
  joinedFrom: string | null;
  joinedTo: string | null;
  gender: "male" | "female" | null;
  ageMin: number | null;
  ageMax: number | null;
  /** Extra fields (profession, qualification, quartier…), all of which must match. "=" in front: exactly this answer. */
  fields: Record<string, string>;
  /** Records with something missing, or with nothing missing. */
  records: "incomplete" | "complete" | null;
  /** A department, or "none" for the people who are in none. */
  department: string | null;
  page: number;
}

/** Where an extra field is shown, in the filters and in the export. A church's own fields go under "other". */
export const FIELD_GROUPS = {
  work: ["situation_pro", "profession", "activite", "qualification", "niveau_etudes", "fonction"],
  family: ["etat_civil", "type_mariage", "tel_conjoint"],
  address: ["quartier", "commune", "ville", "province", "pays"],
  church: ["forme_bapteme", "affermissement", "eglise_provenance"],
} as const;
export type FieldGroup = keyof typeof FIELD_GROUPS | "other";
export function groupOfField(key: string): FieldGroup {
  for (const [group, keys] of Object.entries(FIELD_GROUPS)) if ((keys as readonly string[]).includes(key)) return group as FieldGroup;
  return "other";
}
/** Fields that make no sense as a filter: phone numbers, notes, and places everybody shares. */
export const isFilterField = (key: string) => !/^(tel_|notes)/.test(key) && key !== "province" && key !== "pays";
const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/;

/**
 * Work, asked on the registration form for every church. Kept with the
 * person's extra fields (`custom_fields`) under these keys, so the list can
 * show and filter them like the fields imported from 7.5.
 */
export const WORK_KEYS = ["situation_pro", "profession", "activite"] as const;
export const WORK_SITUATIONS = [
  "salarie",
  "fonctionnaire",
  "liberale",
  "entrepreneur",
  "sans_emploi",
  "etudiant",
  "foyer",
  "retraite",
  "autre",
] as const;
export type WorkSituation = (typeof WORK_SITUATIONS)[number];
/** Situations for which the form asks what the person does: their activity or business. */
export const ACTIVITY_SITUATIONS = ["liberale", "entrepreneur", "sans_emploi"] as const satisfies readonly WorkSituation[];

export function isWorkSituation(value: unknown): value is WorkSituation {
  return typeof value === "string" && (WORK_SITUATIONS as readonly string[]).includes(value);
}
export function asksActivity(situation: unknown): boolean {
  return typeof situation === "string" && (ACTIVITY_SITUATIONS as readonly string[]).includes(situation);
}

export interface WorkValues {
  situation_pro: WorkSituation | null;
  profession: string | null;
  activite: string | null;
}

/**
 * The person's extra fields with the work answers written in. Other extra
 * fields are kept; an empty answer removes its key; the activity is dropped
 * when the situation no longer asks for it.
 */
export function withWork(current: unknown, work: WorkValues): Record<string, unknown> {
  const next: Record<string, unknown> =
    current && typeof current === "object" && !Array.isArray(current) ? { ...(current as Record<string, unknown>) } : {};
  const values: Record<(typeof WORK_KEYS)[number], string | null> = {
    situation_pro: work.situation_pro,
    profession: work.profession,
    activite: asksActivity(work.situation_pro) ? work.activite : null,
  };
  for (const key of WORK_KEYS) {
    const value = values[key]?.trim();
    if (value) next[key] = value;
    else delete next[key];
  }
  return next;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** A calendar date as typed by a date field, or nothing. */
export function isoDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
}

/** Reads the directory filters from the address; anything unknown is ignored. */
export function parseDirectoryQuery(params: Record<string, string | string[] | undefined>): DirectoryQuery {
  const status = first(params.status);
  const branch = first(params.branch);
  const page = Number.parseInt(first(params.page), 10);
  const age = (value: string) => {
    const n = Number.parseInt(value, 10);
    return Number.isInteger(n) && n >= 0 && n <= 120 ? n : null;
  };
  const gender = first(params.gender);
  const fields: Record<string, string> = {};
  // "field" and "value": one criterion, as in links kept from before.
  const asked = [...Object.entries(params).filter(([name]) => name.startsWith("f_")).map(([name, value]) => [name.slice(2), first(value)]), [first(params.field), first(params.value)]];
  for (const [key, value] of asked) {
    const text = value.trim().slice(0, 80);
    if (FIELD_KEY.test(key) && text.replace(/[\s,=]/g, "") !== "" && Object.keys(fields).length < 20) fields[key] = text;
  }
  return {
    search: first(params.q).trim().slice(0, 80),
    status: isMemberStatus(status) ? status : null,
    branchId: UUID.test(branch) ? branch : null,
    archived: first(params.archived) === "1",
    joinedFrom: isoDate(first(params.from)),
    joinedTo: isoDate(first(params.to)),
    gender: gender === "male" || gender === "female" ? gender : null,
    ageMin: age(first(params.agemin)),
    ageMax: age(first(params.agemax)),
    fields,
    records: first(params.records) === "incomplete" ? "incomplete" : first(params.records) === "complete" ? "complete" : null,
    department: first(params.department) === "none" || UUID.test(first(params.department)) ? first(params.department) : null,
    page: Number.isInteger(page) && page > 1 ? Math.min(page, 10_000) : 1,
  };
}

/** Address of a directory page that keeps the current filters. */
export function directoryHref(query: DirectoryQuery, page: number, base = "/app/members"): string {
  const params = new URLSearchParams();
  if (query.search) params.set("q", query.search);
  if (query.status) params.set("status", query.status);
  if (query.branchId) params.set("branch", query.branchId);
  if (query.archived) params.set("archived", "1");
  if (query.joinedFrom) params.set("from", query.joinedFrom);
  if (query.joinedTo) params.set("to", query.joinedTo);
  if (query.gender) params.set("gender", query.gender);
  if (query.ageMin !== null) params.set("agemin", String(query.ageMin));
  if (query.ageMax !== null) params.set("agemax", String(query.ageMax));
  for (const [key, value] of Object.entries(query.fields)) params.set(`f_${key}`, value);
  if (query.records) params.set("records", query.records);
  if (query.department) params.set("department", query.department);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `${base}?${text}` : base;
}

/** Whether any filter narrows the register. */
export const isFiltered = (query: DirectoryQuery) => directoryHref({ ...query, page: 1 }, 1) !== "/app/members";

export const pageCount = (total: number) => Math.max(1, Math.ceil(total / PAGE_SIZE));

/** Screens of the members module besides the register and the records. */
export const MEMBER_TOOLS = ["applications", "dashboard", "import", "fields", "export", "excel", "celebrations", "cards", "duplicates", "extractions"] as const;

/** Route below `/app/members`: the list, `new`, one member (`<uuid>` and `<uuid>/edit`), or `households/…`. */
export function isMembersRoute(parts: readonly string[]): boolean {
  if (parts.length === 0) return true;
  if (parts.length === 1 && (MEMBER_TOOLS as readonly string[]).includes(parts[0])) return true;
  // Households live under the members module: the list, `new`, or one household.
  if (parts[0] === "households") return parts.length === 1 || (parts.length === 2 && (parts[1] === "new" || UUID.test(parts[1])));
  if (parts.length === 1) return parts[0] === "new" || UUID.test(parts[0]);
  return parts.length === 2 && UUID.test(parts[0]) && parts[1] === "edit";
}

/** Same lists as the database checks (migration `households_relationships`). */
export const HOUSEHOLD_ROLES = ["head", "spouse", "child", "relative", "other"] as const;
export const RELATIONSHIP_KINDS = ["spouse", "parent", "child", "guardian", "sibling", "relative", "other"] as const;
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

/** Seen from the other party: if X is the person's parent, the person is X's child. */
export const INVERSE_KIND: Record<RelationshipKind, RelationshipKind | "ward"> = {
  spouse: "spouse",
  parent: "child",
  child: "parent",
  guardian: "ward",
  sibling: "sibling",
  relative: "relative",
  other: "other",
};

/** Same lists as the database checks (migrations `lifecycle`, `custom_fields_and_import`). */
export const FIELD_TYPES = ["text", "number", "date", "choice"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export const DASHBOARD_PERIODS = [30, 90, 365] as const;

export interface FieldDefinition {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  options: string[];
  archived: boolean;
}
