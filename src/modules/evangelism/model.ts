/** Division 14: evangelism and soul winning. Rules shared by the screens and the field forms. */

export const CATEGORIES = ["street", "door_to_door", "community", "workplace", "university", "crusade", "church_planting", "mission_trip", "digital", "seasonal", "hospital", "prison", "market", "media", "village", "other"] as const;
export const PLAN_STATUSES = ["draft", "submitted", "approved", "returned"] as const;
export const CAMPAIGN_STATUSES = ["draft", "submitted", "approved", "returned", "postponed", "completed", "cancelled"] as const;
/** What a person may ask for when they leave a response; "reached" is only ever a count. */
export const REQUESTS = ["prayer", "information", "decision", "follow_up"] as const;
export type RequestKind = (typeof REQUESTS)[number];
/** In the field, two more answers: someone coming back to faith, someone who already has a church. */
export const FIELD_REQUESTS = ["decision", "reconciliation", "prayer", "information", "follow_up", "churched"] as const;
export const AGE_GROUPS = ["child", "teen", "young", "adult", "senior"] as const;
/** Guardian rules follow from the age group. */
export const bandOf = (group: string) => (group === "child" || group === "teen" ? "minor" : group ? "adult" : "unknown");
export const TEAM_ROLES = ["evangelist", "team_leader", "intercessor", "follow_up", "logistics", "singer", "other"] as const;
export const BUDGET_LINES = ["transport", "literature", "sound", "media", "welcome", "crusade", "follow_up", "misc"] as const;
export const CHANNELS = ["phone", "sms", "whatsapp", "email", "visit"] as const;
export const LANGUAGES = ["fr", "en", "sw", "ln", "lu", "kg", "other"] as const;
export const AGE_BANDS = ["adult", "minor", "unknown"] as const;
export const FOLLOW_UP_STATUSES = ["awaiting_assignment", "assigned", "first_contact_pending", "contacted", "scheduled", "discipleship_invited", "discipleship_started", "connected", "paused", "declined", "closed"] as const;
export const MANUAL_FOLLOW_UP = ["contacted", "scheduled", "discipleship_invited", "discipleship_started", "paused", "closed"] as const;
export const OPEN_FOLLOW_UP = ["awaiting_assignment", "assigned", "first_contact_pending", "contacted", "scheduled", "discipleship_invited", "discipleship_started"] as const;
export const INTERACTION_KINDS = ["call", "visit", "message", "meeting", "attempt"] as const;
export const REFERRAL_TARGETS = ["bible_study", "new_believers", "pathway", "programme", "small_group", "mentor"] as const;
export const PERIODS = ["q1", "q2", "q3", "q4", ...Array.from({ length: 12 }, (_, index) => `m${index + 1}`)] as const;
export const EVANGELISM_TABS = ["overview", "campaigns", "missions", "prayer", "followup", "team", "budget", "reports", "digital", "strategy", "field", "settings"] as const;
export const MISSION_SCOPES = ["local", "regional", "national", "international"] as const;
export const PARTNER_KINDS = ["host_church", "organisation", "sponsor", "other"] as const;
export const PARTICIPANT_ROLES = ["leader", "pastor", "member", "medical", "logistics", "media", "intercessor", "other"] as const;
export const PRAYER_CONFIDENTIALITY = ["private", "pastoral", "shared"] as const;
export const RESOURCE_KINDS = ["video", "audio", "text", "tract", "image", "link"] as const;
export const REFERRAL_SOURCES = ["website", "facebook", "whatsapp", "youtube", "instagram", "tiktok", "radio", "friend", "other"] as const;
export type EvangelismTab = (typeof EVANGELISM_TABS)[number];
export const isEvangelismTab = (value: unknown): value is EvangelismTab => typeof value === "string" && (EVANGELISM_TABS as readonly string[]).includes(value);

/** Contact details are kept only with consent; a minor's also need a guardian's consent. Same rule as the database. */
export function contactAllowed(input: { consent: boolean; ageBand: string; guardianConsent: boolean }): boolean {
  return input.consent && (input.ageBand !== "minor" || input.guardianConsent);
}

/** Share in whole percent, or null when there is nothing to divide. */
export const share = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part * 100) / whole) : null);

export interface EvangelismDashboard {
  campaigns: Record<string, number>;
  reached: number;
  prayers: number;
  info_requests: number;
  decisions_reported: number;
  activities: number;
  responses: number;
  responses_by_request: Partial<Record<RequestKind, number>>;
  consented: number;
  assigned: number;
  contacted: number;
  discipleship: number;
  discipleship_started: number;
  connected: number;
  withdrawn: number;
  awaiting: number;
  overdue: number;
  by_month: { month: number; reached: number; responses: number }[];
  by_branch: { branch_id: string; reached: number; responses: number }[];
  spent_usd: number;
  online: number;
  by_source: Record<string, number>;
  reporters: number;
  interactions: number;
  missions: { by_status: Record<string, number>; participants: number; reached: number };
  prayer: { campaigns: number; participants: number; commitments: number; prayed: number };
  strategy: { id: string; title: string; status: string; target_reached: number | null; target_responses: number | null; target_followed: number | null } | null;
}

export interface BudgetData {
  lines: { line: string; planned: number; requested: number; paid: number }[];
  requests: { reference: string | null; subject: string; line: string; currency: string; amount: number; status: string; on: string }[];
  /** Approved outings within two weeks whose budget has not been asked for. */
  without_request: { id: string; title: string; starts_on: string; budget_usd: number }[];
}
export const REPORT_COLUMNS = ["outings", "reached", "decisions", "reconciliations", "literature", "contacts", "baptised", "joined", "spent_usd"] as const;
export interface ReportData {
  months: ({ month: number } & Record<(typeof REPORT_COLUMNS)[number], number>)[];
  by_category: { category: string; outings: number; reached: number; decisions: number }[];
  /** Approved outings whose dates have passed without being closed. */
  late_reports: { id: string; title: string; ends_on: string }[];
}

export interface CampaignSummary {
  activities: number;
  reached: number;
  prayers: number;
  decisions_reported: number;
  responses: number;
  consented: number;
  followed: number;
  committed_usd: number;
  paid_usd: number;
  requests: { reference: string | null; subject: string; amount: number; currency: string; status: string }[];
}

export interface MissionSummary {
  participants: number;
  confirmed: number;
  minors: number;
  vetted: number;
  reports: number;
  reached: number;
  missing: string | null;
  committed_usd: number;
  paid_usd: number;
  requests: { reference: string | null; subject: string; amount: number; currency: string; status: string }[];
}

export interface PrayerSummary {
  participants: number;
  commitments: number;
  prayed: number;
  requests: number;
  by_day: { day: string; commitments: number; prayed: number }[];
}

/** Which safeguard a mission still lacks, as the database words it, mapped to a wording key. */
export const MISSING_KEYS: Record<string, string> = {
  "a mission needs its leader": "leader",
  "a mission needs its emergency plan": "emergency",
  "minors take part: declare it": "declare",
  "a mission with minors needs its safeguarding arrangements": "safeguarding",
  "a mission with minors needs at least one vetted adult": "vetted",
};

/** A field record waiting on the phone until the network comes back. */
export interface QueuedRecord {
  kind: "activity" | "response";
  clientRef: string;
  campaignId: string;
  savedAt: string;
  data: Record<string, string | boolean | string[]>;
}
export const QUEUE_KEY = "eyano-field-queue-v1";
export function parseQueue(raw: string | null): QueuedRecord[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is QueuedRecord => Boolean(item && typeof item === "object" && "clientRef" in item && "kind" in item)) : [];
  } catch {
    return [];
  }
}
