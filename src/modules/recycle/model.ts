/** Kinds of records the recycle bin takes, as in `app.recycle_kinds`. */
export const RECYCLE_KINDS = [
  "person", "household", "event", "service", "ministry", "ministry_activity", "reading_plan", "formation", "interview", "small_group", "pathway",
  "campaign", "mission", "prayer_campaign", "course", "class", "programme", "message", "document", "meeting", "risk", "asset", "compliance",
  "social_case", "beneficiary", "register_entry", "partner", "branch", "fin_project", "pledge", "recurring", "resource", "guest", "preaching", "task",
] as const;
export type RecycleKind = (typeof RECYCLE_KINDS)[number];
export const isRecycleKind = (value: unknown): value is RecycleKind => (RECYCLE_KINDS as readonly unknown[]).includes(value);

/** What the preview says, ready to show. */
export interface RecyclePreview {
  label: string;
  /** Why it is kept whatever happens: an account, a message already sent… */
  refusal: string | null;
  /** Other records that depend on it, by table. */
  blockers: Record<string, number>;
  /** What leaves with it, by table. */
  attached: Record<string, number>;
  /** Links simply undone (people of a family). */
  links: number;
}

/** Table names as words. Several tables share one word: their counts add up. */
export const TABLE_WORDS: Record<string, string> = {
  members: "member", member_status_history: "history", baptisms: "baptism", person_relationships: "relationship", followups: "followup", followup_contacts: "followup",
  membership_applications: "application", consent_records: "consent", comm_consents: "consent", ministry_members: "teamPlace", small_group_members: "teamPlace", care_reminders: "reminder",
  volunteer_profiles: "teamPlace", attendance_records: "attendance", attendance_corrections: "attendance", attendance_sessions: "service", fin_entries: "money", fin_pledges: "pledge", fin_requests: "money",
  social_aids: "aid", ev_registrations: "registration", ev_payments: "money", pastoral_cases: "pastoral", pastoral_interviews: "pastoral", interview_bookings: "appointment", counseling_appointments: "appointment",
  academy_students: "student", academy_enrolments: "student", academy_classes: "class", hr_employees: "employee", service_assignments: "assignment", service_items: "assignment",
  ministry_activities: "activity", ministry_tasks: "task", operational_tasks: "task", ministry_attendance: "attendance", small_group_meetings: "meeting", small_group_attendance: "attendance",
  comm_messages: "message", comm_deliveries: "message", reading_enrollments: "reader", bible_readers: "reader", reading_plan_days: "day", social_cases: "socialCase", social_beneficiaries: "beneficiary", social_register_entries: "register",
  social_settings: "socialDepartment", persons: "person", households: "household", members_count: "member", events: "event", role_assignments: "role", pathway_enrollments: "participant", formation_participants: "participant",
  mission_participants: "participant", gospel_responses: "response", resource_bookings: "booking", ev_team: "teamPlace", ev_programme: "line", ev_budget_lines: "line",
};

/** Adds the counts that share a word, largest first. Unknown tables count as "other". */
export function inWords(counts: Record<string, number>): { word: string; count: number }[] {
  const sums = new Map<string, number>();
  for (const [table, count] of Object.entries(counts)) {
    const word = TABLE_WORDS[table] ?? "other";
    sums.set(word, (sums.get(word) ?? 0) + count);
  }
  return [...sums].map(([word, count]) => ({ word, count })).sort((a, b) => Number(a.word === "other") - Number(b.word === "other") || b.count - a.count);
}
