import type { IconName } from "@/components/ui/icon";
import { isModuleEnabled } from "@/lib/tenant/modules";
import type { Church, ModuleKey } from "@/lib/tenant/types";
import { isWebsiteRoute } from "@/modules/cms/areas";
import { isMembersRoute } from "@/modules/members/model";

export type AdminGroup = "people" | "growth" | "operations" | "reports" | "admin";

export interface AdminSection {
  /** Translation key under `admin.sections`. */
  key:
    | "dashboard"
    | "members"
    | "visitors"
    | "attendance"
    | "reading"
    | "care"
    | "interviews"
    | "celebrations"
    | "planning"
    | "ministries"
    | "social"
    | "evangelism"
    | "hr"
    | "finance"
    | "assets"
    | "academy"
    | "communications"
    | "activities"
    | "events"
    | "website"
    | "reports"
    | "governance"
    | "adminAccounts"
    | "adminRoles"
    | "adminChurches"
    | "adminSettings"
    | "adminAppearance"
    | "adminBin";
  /** Path below `/app`; empty for the dashboard. */
  segment: string;
  icon: IconName;
  group: AdminGroup | null;
  /** Package module that unlocks the section; `null` is always available. */
  module: ModuleKey | null;
}

const SECTIONS: readonly AdminSection[] = [
  { key: "dashboard", segment: "", icon: "home", group: null, module: null },
  { key: "members", segment: "members", icon: "users", group: "people", module: "members" },
  { key: "celebrations", segment: "members/celebrations", icon: "gift", group: "people", module: "members" },
  { key: "visitors", segment: "visitors", icon: "pin", group: "people", module: "visitors" },
  { key: "reading", segment: "reading", icon: "book", group: "growth", module: "bibleReading" },
  { key: "care", segment: "care", icon: "heart", group: "growth", module: "pastoralCare" },
  { key: "interviews", segment: "care/appointments", icon: "chat", group: "growth", module: "pastoralCare" },
  { key: "academy", segment: "academy", icon: "cap", group: "growth", module: "academy" },
  { key: "planning", segment: "planning", icon: "list", group: "growth", module: "planning" },
  { key: "communications", segment: "communications", icon: "mail", group: "operations", module: "messaging" },
  { key: "activities", segment: "activities", icon: "calendar", group: "operations", module: "events" },
  { key: "events", segment: "events", icon: "calendar", group: "operations", module: "events" },
  { key: "attendance", segment: "attendance", icon: "calendar", group: "operations", module: "attendance" },
  { key: "ministries", segment: "ministries", icon: "users", group: "operations", module: "ministries" },
  { key: "social", segment: "social", icon: "heart", group: "operations", module: "ministries" },
  { key: "evangelism", segment: "evangelism", icon: "megaphone", group: "operations", module: "ministries" },
  { key: "hr", segment: "hr", icon: "file", group: "people", module: "hr" },
  { key: "finance", segment: "finance", icon: "wallet", group: "operations", module: "finance" },
  { key: "assets", segment: "assets", icon: "box", group: "operations", module: "finance" },
  { key: "reports", segment: "reports", icon: "chart", group: "reports", module: "reports" },
  { key: "governance", segment: "governance", icon: "file", group: "reports", module: "reports" },
  // Administration, as in SLM App v7.5: Comptes, Rôles, Églises, Paramètres.
  { key: "adminAccounts", segment: "admin", icon: "users", group: "admin", module: null },
  { key: "adminRoles", segment: "admin/roles", icon: "check", group: "admin", module: null },
  { key: "adminChurches", segment: "admin/churches", icon: "globe", group: "admin", module: null },
  { key: "adminSettings", segment: "admin/settings", icon: "edit", group: "admin", module: null },
  { key: "adminAppearance", segment: "admin/appearance", icon: "palette", group: "admin", module: null },
  { key: "adminBin", segment: "admin/bin", icon: "trash", group: "admin", module: null },
  { key: "website", segment: "website", icon: "globe", group: "admin", module: "website" },
];

/**
 * Who sees each menu entry: any one of these permissions (at any scope), or
 * serving in a department where the entry is marked `department`. Hiding is a
 * convenience; every page and every row is checked again by the database.
 */
const SECTION_RULES: Record<AdminSection["key"], { any: readonly string[]; department?: boolean }> = {
  dashboard: { any: [] },
  members: { any: ["persons.view"] },
  celebrations: { any: ["persons.view"] },
  visitors: { any: ["persons.view"] },
  reading: { any: ["reading.view", "reading.manage", "reading.encourage"] },
  care: { any: ["care.dashboard", "care.cases.open", "care.cases.reassign", "care.prayer.manage", "care.rules.manage", "discipleship.manage", "groups.manage"] },
  interviews: { any: ["care.appointments.manage", "care.interviews.all", "care.reception"] },
  academy: { any: ["academy.view", "academy.manage", "academy.finance", "academy.certify"] },
  planning: { any: ["planning.view", "planning.manage", "planning.calendar", "sermons.draft"] },
  communications: { any: ["comms.view", "comms.send", "comms.approve", "comms.manage"], department: true },
  activities: { any: ["events.view", "events.manage", "events.approve"] },
  events: { any: ["events.view", "events.manage", "events.approve", "events.checkin"] },
  attendance: { any: ["attendance.view", "attendance.record", "attendance.manage", "services.plan", "children.checkin", "children.care", "facilities.view", "facilities.book", "facilities.manage", "tasks.manage"] },
  ministries: { any: ["ministries.view", "ministries.manage"], department: true },
  social: { any: ["social.view", "social.approve", "social.manage", "social.treasury"], department: true },
  evangelism: { any: ["evangelism.view", "evangelism.manage", "evangelism.approve"], department: true },
  hr: { any: ["hr.view", "hr.manage", "hr.payroll", "hr.approve"] },
  finance: { any: ["finance.view", "finance.enter", "finance.validate", "finance.giving", "finance.request", "finance.approve", "finance.authorize", "finance.manage", "logistics.manage"] },
  assets: { any: ["facilities.view", "facilities.manage", "logistics.manage", "finance.view"] },
  website: { any: ["cms.view", "cms.create", "cms.edit", "cms.approve", "cms.publish", "cms.archive", "inquiries.view", "inquiries.manage"] },
  reports: { any: ["persons.view", "attendance.view", "finance.view", "reading.view", "ministries.view", "care.dashboard", "governance.view", "events.view", "academy.view", "comms.view", "hr.view"] },
  governance: { any: ["governance.view", "governance.manage", "governance.approve", "access.view", "audit.view", "privacy.manage", "facilities.view", "facilities.manage"] },
  adminAccounts: { any: ["access.view", "access.manage"] },
  adminRoles: { any: ["access.view", "roles.manage"] },
  adminChurches: { any: ["structure.manage", "persons.view"] },
  adminSettings: { any: ["settings.view", "settings.manage", "organization.edit"] },
  adminAppearance: { any: ["settings.view", "settings.manage", "organization.edit"] },
  adminBin: { any: ["persons.archive", "settings.manage", "ministries.manage", "events.manage", "attendance.manage", "governance.manage", "finance.manage", "academy.manage", "evangelism.manage", "groups.manage", "social.manage"] },
};

/** The entries this person's roles open: permissions held, and whether they serve in a department. */
export function sectionsForUser(sections: AdminSection[], held: ReadonlySet<string>, servesInDepartment: boolean): AdminSection[] {
  return sections.filter((section) => {
    const rule = SECTION_RULES[section.key];
    if (rule.any.length === 0) return true;
    return rule.any.some((code) => held.has(code)) || (rule.department === true && servesInDepartment);
  });
}

export const ADMIN_GROUPS: readonly AdminGroup[] = ["people", "growth", "operations", "reports", "admin"];
/** Screens below `/app/admin`. */
export const ADMINISTRATION_TOOLS = ["roles", "churches", "settings", "appearance", "bin"];
export const WEBSITE_SEGMENT = "website";
export const MEMBERS_SEGMENT = "members";
export const VISITORS_SEGMENT = "visitors";
/** Divisions 02 and 04: a list, and one record addressed by its id. */
export const RECORD_SEGMENTS = ["attendance", "reading", "care", "planning", "finance", "ministries", "social", "evangelism", "hr", "communications", "events", "activities"];
/** Screens of Division 02 below `/app/attendance`. */
export const OPERATIONS_TOOLS = ["volunteers", "facilities", "tasks", "dashboard"];
/** Screens of Division 03 below `/app/care`. */
export const CARE_TOOLS = ["discipleship", "groups", "appointments"];
/** Screens of Division 04 below `/app/reading`. */
export const READING_TOOLS = ["dashboard", "devotionals", "formation", "messages"];
/** Screens of Division 07 below `/app/finance`. */
export const FINANCE_TOOLS = ["income", "grid", "team", "giving", "requests", "recurring", "transfers", "reconciliation", "mobile", "budget", "projects", "reports", "closing", "audit", "entries", "import", "accounts", "suppliers"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Records below `/app/academy`. */
export const ACADEMY_RECORDS = ["courses", "classes", "students"];
export const MORE_SEGMENT = "more";
/** Routes below `/app` that are not package modules. */
const FIXED_SEGMENTS = [MORE_SEGMENT, "import"];

/** Bottom navigation holds at most five items; the fifth is "More". */
const BOTTOM_NAV_PRIMARY = 4;
const BOTTOM_NAV_ORDER: AdminSection["key"][] = ["dashboard", "members", "reading", "care", "attendance", "visitors"];

export function adminHref(segment: string): string {
  return segment ? `/app/${segment}` : "/app";
}

/**
 * Sections included in the church's package. Hiding is a convenience: the database decides access.
 * A church whose website lives elsewhere gets a link to it instead of the website manager.
 */
export function getAdminSections(church: Pick<Church, "packageId" | "extraModules" | "externalSite">): AdminSection[] {
  return SECTIONS.filter((section) => (section.module === null || isModuleEnabled(church, section.module)) && !(section.key === "website" && church.externalSite));
}

/** Splits the enabled sections between the mobile bottom navigation and the "More" screen. */
export function splitForBottomNav(sections: AdminSection[]): { primary: AdminSection[]; more: AdminSection[] } {
  const primary = BOTTOM_NAV_ORDER.flatMap((key) => sections.find((section) => section.key === key) ?? []).slice(
    0,
    BOTTOM_NAV_PRIMARY,
  );
  return { primary, more: sections.filter((section) => !primary.includes(section)) };
}

/** Whether an application path (`/app`, `/app/members`, …) exists for this church. */
export function isAdminRoute(church: Pick<Church, "packageId" | "extraModules" | "externalSite">, path: string): boolean {
  const [, root, segment = "", ...deeper] = path.split("/");
  if (root !== "app") return false;
  const enabled = getAdminSections(church).some((section) => section.segment === segment);
  if (segment === WEBSITE_SEGMENT) return enabled && isWebsiteRoute(deeper);
  if (segment === MEMBERS_SEGMENT) return enabled && isMembersRoute(deeper);
  // Visitors: the list, `new`, or one journey.
  if (segment === VISITORS_SEGMENT) return enabled && deeper.length <= 1 && isMembersRoute(deeper);
  // Academy: the workspace, or one course, class or student.
  if (segment === "academy") return enabled && (deeper.length === 0 || (deeper.length === 2 && ACADEMY_RECORDS.includes(deeper[0]) && UUID.test(deeper[1])));
  // Pastoral interviews: the register, `new`, the needs, the follow-ups entrusted, or one interview sheet.
  if (segment === "care" && deeper[0] === "appointments" && deeper.length === 2) return enabled && (deeper[1] === "new" || deeper[1] === "person" || deeper[1] === "needs" || deeper[1] === "entrusted" || UUID.test(deeper[1]));
  if (segment === "activities" && (deeper[0] === "new" || deeper[0] === "file")) return enabled && deeper.length === 1;
  // Assets: the register, `new`, the Excel file, one asset, its works or its running sheet.
  if (segment === "assets") return enabled && (deeper.length === 0 || (deeper.length === 1 && (deeper[0] === "new" || deeper[0] === "export" || UUID.test(deeper[0]))) || (deeper.length === 2 && UUID.test(deeper[0]) && (deeper[1] === "work" || deeper[1] === "sheet")));
  if (segment === "ministries" && (deeper[0] === "couples" || deeper[0] === "worship")) return enabled && deeper.length === 1;
  // Reports of the week, and one department's questions.
  if (segment === "ministries" && deeper[0] === "service") return enabled && (deeper.length === 1 || (deeper.length === 2 && UUID.test(deeper[1])));
  // The report as a file, and the safety copy.
  if (segment === "finance" && deeper[0] === "reports" && deeper[1] === "file") return enabled && deeper.length === 2;
  if (segment === "admin" && deeper[0] === "settings" && deeper[1] === "backup") return deeper.length === 2;
  if (segment === "admin") return deeper.length === 0 || (deeper.length === 1 && ADMINISTRATION_TOOLS.includes(deeper[0]));
  if (RECORD_SEGMENTS.includes(segment)) {
    const tool = deeper.length === 1 && ((segment === "attendance" && OPERATIONS_TOOLS.includes(deeper[0])) || (segment === "care" && CARE_TOOLS.includes(deeper[0])) || (segment === "reading" && READING_TOOLS.includes(deeper[0])) || (segment === "finance" && FINANCE_TOOLS.includes(deeper[0])));
    return enabled && (deeper.length === 0 || tool || (deeper.length === 1 && UUID.test(deeper[0])));
  }
  return deeper.length === 0 && (FIXED_SEGMENTS.includes(segment) || enabled);
}
