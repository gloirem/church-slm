import type { AdminSection } from "@/modules/admin/sections";

/** The screens a department works with every day, by its code. First match wins. */
const TOOLS: readonly (readonly [code: RegExp, tools: readonly (readonly [key: string, href: string, section: AdminSection["key"]])[]])[] = [
  [/^social/, [["social", "/app/social", "social"]]],
  [/^(evangel|mission)/, [["evangelism", "/app/evangelism", "evangelism"], ["visitors", "/app/visitors", "visitors"]]],
  [/^(finance|tresor)/, [["finance", "/app/finance", "finance"], ["giving", "/app/finance/income", "finance"]]],
  [/^(protocol|usher|accueil|cultes)/, [["attendance", "/app/attendance", "attendance"], ["visitors", "/app/visitors", "visitors"]]],
  [/^(bapt|ecodim|education)/, [["academy", "/app/academy", "academy"]]],
  [/^(corps_pastoral|anciens|diaconat)/, [["interviews", "/app/care/appointments", "interviews"], ["care", "/app/care", "care"]]],
  [/^visite/, [["care", "/app/care", "care"], ["visitors", "/app/visitors", "visitors"]]],
  [/^cellule/, [["groups", "/app/care/groups", "care"]]],
  [/^(gestion_des_assets|logistique|securite)/, [["facilities", "/app/attendance/facilities", "attendance"]]],
  [/^(construction|projet)/, [["projects", "/app/finance/projects", "finance"]]],
  [/^(presse|media)/, [["website", "/app/website", "website"], ["communications", "/app/communications", "communications"]]],
  [/^administration/, [["members", "/app/members", "members"], ["communications", "/app/communications", "communications"]]],
  [/^juridique/, [["governance", "/app/governance", "governance"]]],
  [/^(jeun|homme|femme|s.{0,2}urs|louange|interces)/, [["events", "/app/events", "events"]]],
];

const reads = (text: string) => /^(evangel|mission)/.test(text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());

/** The evangelism department, told by its code or by its name. */
export const isEvangelismDepartment = (row: { code?: string; name: string }) => reads(row.code ?? "") || reads(row.name);

/** Where a department opens: evangelism works on its own menu page, the others on their department page. */
export const departmentHref = (row: { id: string; code?: string; name: string }, seesEvangelism: boolean) =>
  seesEvangelism && isEvangelismDepartment(row) ? "/app/evangelism" : `/app/ministries/${row.id}`;

export function departmentTools(code: string, visible: ReadonlySet<string>) {
  const found = TOOLS.find(([pattern]) => pattern.test(code))?.[1] ?? [];
  return found.filter(([, , section]) => visible.has(section)).map(([key, href]) => ({ key, href }));
}

export type DepartmentHome = {
  code: string;
  couples: boolean;
  phones: Record<string, string>;
  events: { id: string; title: { fr?: string; en?: string } | null; starts_at: string; venue: string | null; past: boolean }[];
  reports: { id: string; held_on: string; by: string; state: string }[];
  documents: { id: string; title: string; note: string | null }[];
};

/** A number WhatsApp understands: country code first, digits only. Null when it cannot be one. */
export function whatsappNumber(phone: string): string | null {
  let digits = phone.split(/[/,;]/)[0].replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (/^0\d{9}$/.test(digits)) digits = `243${digits.slice(1)}`;
  else if (/^[89]\d{8}$/.test(digits)) digits = `243${digits}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}
