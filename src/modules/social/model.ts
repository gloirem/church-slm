/** Social department: the rules of the church's "Social SLM" tool, shared by the screens. */

export const CASE_TYPES = ["urgent", "bereavement", "medical", "widow", "orphan", "prisoner", "disaster", "in_kind", "schooling", "livelihood"] as const;
export const PRIORITIES = ["P1", "P2", "P3", "P4"] as const;
export const CASE_STATUSES = ["registered", "assessed", "in_decision", "deferred", "granted", "paid", "follow_up", "long_term", "closed", "refused", "referred"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];
export const OPEN_STATUSES: readonly CaseStatus[] = ["registered", "assessed", "in_decision", "deferred", "granted", "paid"];
export const CLOSED_STATUSES: readonly CaseStatus[] = ["closed", "refused", "referred"];
export const MANUAL_STATUSES = ["deferred", "long_term", "follow_up", "referred", "refused", "closed"] as const;
export const CATEGORIES = ["A", "B", "C"] as const;
export const HEADINGS = ["bereavement", "medical", "schooling", "other", "christmas", "reserve", "operations"] as const;
export type Heading = (typeof HEADINGS)[number];
export const MODES = ["provider", "mobile_money", "cash", "bank", "in_kind"] as const;
export const AID_STATUSES = ["awaiting_pastor", "granted", "paid", "countersigned", "refused", "cancelled"] as const;
export const REGISTERS = ["schooling", "chronic", "bereavement", "monthly", "christmas", "widow", "orphan", "prisoner", "other"] as const;
export const EXIT_REASONS = ["studies_done", "improved", "no_longer_eligible", "healed", "deceased", "moved", "helped_elsewhere", "other"] as const;
export const PARTNER_KINDS = ["health", "school", "legal", "ngo", "church", "government", "business", "employment", "other"] as const;
export const INCOME_SOURCES = ["offering", "allocation", "gift", "collection", "fundraising"] as const;
export const VISIT_PLACES = ["home", "hospital", "prison", "church", "other"] as const;
/** The five answers to a request, for a leader and for the senior pastor. */
export const OUTCOMES = ["full", "partial", "deferred", "refused", "referred"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const SOCIAL_TABS = ["overview", "cases", "people", "registers", "budget", "fund", "statement", "store", "calendar", "report", "oncall", "guide", "settings"] as const;
export type SocialTab = (typeof SOCIAL_TABS)[number];
export const isSocialTab = (value: unknown): value is SocialTab => typeof value === "string" && (SOCIAL_TABS as readonly string[]).includes(value);

/** The tool's nine criteria, each scored 0 to 3 (27 points). Labels live in the wording files. */
export const CRITERIA_COUNT = 9;
export const LEVELS = ["low", "moderate", "high", "critical"] as const;
export type Level = (typeof LEVELS)[number];
export function levelOf(total: number): Level {
  return total <= 8 ? "low" : total <= 15 ? "moderate" : total <= 21 ? "high" : "critical";
}
/** Default heading for an aid, from the case type. */
export function headingFor(type: string): Heading {
  if (type === "bereavement") return "bereavement";
  if (type === "medical") return "medical";
  if (type === "schooling" || type === "orphan") return "schooling";
  return "other";
}
/** Whether an aid will wait for the senior pastor: the same rule as the database, shown before deciding. */
export function needsPastor(input: { kind: "cash" | "in_kind"; amount: number | null; currency: "USD" | "CDF"; thresholdUsd: number; thresholdCdf: number; teamMember: boolean }): boolean {
  if (input.teamMember) return true;
  if (input.kind !== "cash" || input.amount === null) return false;
  return input.amount > (input.currency === "USD" ? input.thresholdUsd : input.thresholdCdf);
}

/** The useful part of the tool's file: its embedded state. */
export function extractSocialState(text: string): Record<string, unknown> | null {
  let raw = text.trim();
  if (raw.startsWith("<")) {
    const match = /<script[^>]*id=["']slm-embed["'][^>]*>([\s\S]*?)<\/script>/i.exec(raw);
    if (!match) return null;
    raw = match[1];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const state = parsed && typeof parsed === "object" && "S" in parsed ? (parsed as { S: unknown }).S : parsed;
    if (!state || typeof state !== "object") return null;
    const record = state as Record<string, unknown>;
    return record.seuils && record.rep && Array.isArray(record.dossiers) ? record : null;
  } catch {
    return null;
  }
}
/** What the file holds, for a last look before importing; only settings, budgets and partners are sent. */
export function summarizeSocialState(state: Record<string, unknown>) {
  const budgets = state.budgets && typeof state.budgets === "object" ? (state.budgets as Record<string, { rec?: unknown[] }>) : {};
  const list = (key: string) => (Array.isArray(state[key]) ? (state[key] as unknown[]).length : 0);
  return {
    years: Object.keys(budgets).filter((year) => /^\d{4}$/.test(year)).sort(),
    recurring: Object.values(budgets).reduce((sum, budget) => sum + (Array.isArray(budget?.rec) ? budget.rec.length : 0), 0),
    partners: list("partners"),
    people: list("benef"),
    cases: list("dossiers"),
  };
}
export function importPayload(state: Record<string, unknown>): Record<string, unknown> {
  const keep = ["seuils", "rep", "bareme", "plancher", "maxUrg", "budgets", "partners"];
  return { ...Object.fromEntries(keep.filter((key) => key in state).map((key) => [key, state[key]])), benef: [], dossiers: [] };
}

export interface SocialDashboard {
  my_roles: string[];
  can_approve: boolean;
  fund_account: string | null;
  balance_usd: number | null;
  balance_cdf: number | null;
  income_usd: number;
  spent: Partial<Record<Heading, { usd: number; n: number }>>;
  budget: { total_usd: number; envelopes: Partial<Record<Heading, number>>; source: string | null } | null;
  cases_by_status: Partial<Record<CaseStatus, number>>;
  cases_by_type: Record<string, number>;
  cases_by_level: Partial<Record<Level, number>>;
  late: number;
  followups_due: number;
  aids_awaiting_pastor: number;
  aids_to_pay: number;
  aids_to_cosign: number;
  registers: Record<string, number>;
  reviews_due: number;
  beneficiaries: number;
  settings: { threshold_usd: number; threshold_cdf: number; reserve_floor_usd: number; max_urgent_per_year: number; bereavement_scale: Record<string, number>; fund_split: Record<Heading, number>; ministry_id: string; fund_account_id: string | null };
}

export interface SocialFund {
  available: Record<Heading, { USD: number; CDF: number }>;
  received: Partial<Record<Heading, number>>;
  allocation_usd: number;
  /** Entries made in Finances directly on the fund's cash box. */
  journal: { id: string; on: string; direction: "in" | "out"; currency: string; amount: number; label: string | null }[];
}
export interface TeamPerson {
  person_id: string;
  name: string;
  phone: string | null;
  roles: string[];
  me: boolean | null;
  signed_on: string | null;
  in_person: boolean | null;
  recorded_by: string | null;
}

/** Roles in the department: from the team, and from the roles given in Administration. */
export function socialRoles(board: Pick<SocialDashboard, "my_roles"> | null, held: (permission: "social.manage" | "social.treasury") => boolean): string[] {
  return [...new Set([...(board?.my_roles ?? []), ...(held("social.manage") ? ["leader"] : []), ...(held("social.treasury") ? ["treasurer"] : [])])];
}

/** What each role of the team may do on screen; the database checks every action again. */
export function socialAbilities(roles: string[], canApprove: boolean) {
  const has = (...wanted: string[]) => roles.some((role) => wanted.includes(role));
  return {
    lead: has("leader", "assistant"),
    desk: has("leader", "assistant", "secretary"),
    intake: has("leader", "assistant", "secretary", "coordinator", "member", "volunteer"),
    field: has("leader", "assistant", "coordinator", "member", "volunteer"),
    treasurer: has("treasurer"),
    /** Records money received, completes a payment, adds a receipt. */
    money: has("treasurer", "leader", "assistant"),
    team: roles.length > 0,
    approve: canApprove,
  };
}
