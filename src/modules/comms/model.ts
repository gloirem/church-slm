/** Division 09 · Communications & Engagement. */
export const COMMS_TABS = ["overview", "messages", "approvals", "templates", "consents", "settings"] as const;
export type CommsTab = (typeof COMMS_TABS)[number];
export const isCommsTab = (value: unknown): value is CommsTab => typeof value === "string" && (COMMS_TABS as readonly string[]).includes(value);

export const TOPICS = ["announcements", "events", "ministries", "groups", "reading", "academy", "service", "giving"] as const;
export type Topic = (typeof TOPICS)[number];
export const AUDIENCES = ["church", "branch", "ministry", "group", "class", "people"] as const;
export type Audience = (typeof AUDIENCES)[number];
/** Audiences that need someone else's approval. */
export const APPROVED_AUDIENCES: readonly Audience[] = ["church", "branch", "people"];
export const PERSON_TYPES = ["member", "staff", "visitor", "student", "contact"] as const;
export const CHANNELS = ["in_app", "email"] as const;
export const MESSAGE_STATUSES = ["draft", "submitted", "approved", "returned", "sent", "cancelled"] as const;
export const DELIVERY_STATUSES = ["queued", "sending", "sent", "failed", "skipped"] as const;
export const SKIP_REASONS = ["no_consent", "no_address", "no_login", "cap", "provider_off", "cancelled"] as const;
export const CAPTURE_METHODS = ["paper_form", "verbal"] as const;

export interface CommsDashboard {
  provider_ready: boolean;
  email_enabled: boolean;
  waiting_approval: number;
  scheduled: number;
  sent_30d: number;
  deliveries: Record<string, number>;
  skipped: Record<string, number>;
  opt_ins: Record<string, number>;
  reachable: { people: number; with_login: number; with_email: number };
}

/** Counts of a message's deliveries by channel and outcome. */
export interface DeliveryTally {
  channel: string;
  status: string;
  reason: string | null;
  count: number;
}

export function tally(rows: { channel: string; status: string; skip_reason: string | null }[]): DeliveryTally[] {
  const map = new Map<string, DeliveryTally>();
  for (const row of rows) {
    const key = `${row.channel}|${row.status}|${row.skip_reason ?? ""}`;
    const found = map.get(key);
    if (found) found.count += 1;
    else map.set(key, { channel: row.channel, status: row.status, reason: row.skip_reason, count: 1 });
  }
  return [...map.values()].sort((a, b) => a.channel.localeCompare(b.channel) || b.count - a.count);
}
