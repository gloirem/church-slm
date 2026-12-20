import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { SocialDashboard, SocialTab } from "./model";

/** The department's state for this reader: null dashboard means not in the team and not the senior pastor. */
export async function loadSocial(access: MembersAccess, year: number, tab: SocialTab, filter: { status?: string; q?: string }) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const [{ data: settings }, { data: dashboard }] = await Promise.all([
    supabase.from("social_settings").select("ministry_id, fund_account_id").eq("organization_id", organizationId).maybeSingle(),
    supabase.rpc("social_dashboard", { p_organization_id: organizationId, p_year: year }),
  ]);
  const board = (dashboard ?? null) as unknown as SocialDashboard | null;
  const wants = (...tabs: SocialTab[]) => tabs.includes(tab);
  const read = Boolean(board);

  const [cases, beneficiaries, registers, items, moves, budget, recurring, aids, partners, followups, setupOptions] = await Promise.all([
    read && wants("cases", "overview")
      ? (() => {
          let query = supabase.from("social_cases").select("id, number, beneficiary_id, type, priority, status, summary, opened_on, respond_by, follow_up_on").eq("organization_id", organizationId);
          if (filter.status === "open") query = query.in("status", ["registered", "assessed", "in_decision", "deferred", "granted", "paid"]);
          else if (filter.status === "followed") query = query.in("status", ["follow_up", "long_term"]);
          else if (filter.status === "closed") query = query.in("status", ["closed", "refused", "referred"]);
          return query.order("opened_on", { ascending: false }).limit(tab === "overview" ? 8 : 200);
        })()
      : Promise.resolve({ data: [] }),
    read && wants("cases", "people", "registers", "store", "budget", "overview")
      ? supabase.from("social_beneficiaries").select("id, number, full_name, category, team_member, phone, place, household_size, birth_year, guardian, notes, archived_at").eq("organization_id", organizationId).order("full_name").limit(1000)
      : Promise.resolve({ data: [] }),
    read && wants("registers") ? supabase.from("social_register_entries").select("id, register, beneficiary_id, started_on, review_on, ended_on, exit_reason, notes").eq("organization_id", organizationId).order("started_on", { ascending: false }) : Promise.resolve({ data: [] }),
    read && wants("store") ? supabase.from("social_stock_items").select("id, name, unit").eq("organization_id", organizationId).order("name") : Promise.resolve({ data: [] }),
    read && wants("store") ? supabase.from("social_stock_moves").select("id, item_id, direction, quantity, moved_on, donor, beneficiary_id, acknowledged, note, recorded_by_name").eq("organization_id", organizationId).order("moved_on", { ascending: false }).limit(300) : Promise.resolve({ data: [] }),
    read && wants("budget") ? supabase.from("social_budgets").select("year, total_usd, envelopes, rate, source").eq("organization_id", organizationId).eq("year", year).maybeSingle() : Promise.resolve({ data: null }),
    read && wants("budget") ? supabase.from("social_recurring").select("id, label, heading, currency, amount, months, day").eq("organization_id", organizationId).eq("year", year).order("label") : Promise.resolve({ data: [] }),
    read && wants("budget", "overview")
      ? supabase.from("social_aids").select("id, number, case_id, recurring_id, beneficiary_id, kind, heading, currency, amount, description, mode, status, needs_pastor, decided_by_name, pastor_by_name, pastor_note, paid_by_name, paid_on, receipt, cosigned_by_name, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: [] }),
    read && wants("people", "settings") ? supabase.from("social_partners").select("id, name, kind, contact, services, active").eq("organization_id", organizationId).order("name") : Promise.resolve({ data: [] }),
    read && wants("overview") ? supabase.from("social_followups").select("id, case_id, due_on").eq("organization_id", organizationId).is("done_on", null).order("due_on").limit(10) : Promise.resolve({ data: [] }),
    wants("settings") || !settings
      ? Promise.all([
          supabase.from("ministries").select("id, name").eq("organization_id", organizationId).eq("status", "active").order("name"),
          access.can("finance.manage") ? supabase.from("fin_accounts").select("id, name, kind").eq("organization_id", organizationId).is("archived_at", null).neq("kind", "project").order("name") : Promise.resolve({ data: [] }),
        ])
      : Promise.resolve(null),
  ]);
  const people = beneficiaries.data ?? [];
  const nameOf = new Map(people.map((row) => [row.id, row.full_name]));
  const caseNumbers = new Map((cases.data ?? []).map((row) => [row.id, row.number]));
  return {
    settings,
    board,
    cases: cases.data ?? [],
    beneficiaries: people,
    nameOf,
    caseNumbers,
    registers: registers.data ?? [],
    items: items.data ?? [],
    moves: moves.data ?? [],
    budget: budget.data,
    recurring: recurring.data ?? [],
    aids: aids.data ?? [],
    partners: partners.data ?? [],
    followups: followups.data ?? [],
    ministries: setupOptions?.[0].data ?? [],
    accounts: setupOptions?.[1].data ?? [],
  };
}

/** One case with everything the team needs to decide and follow it. */
export async function loadCase(access: MembersAccess, caseId: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { supabase, organizationId } = access;
  const { data: row } = await supabase.from("social_cases").select("id, number, beneficiary_id, type, priority, status, summary, opened_on, respond_by, partner_id, follow_up_on, closed_on, recorded_by_name").eq("id", caseId).maybeSingle();
  if (!row) return null;
  const [beneficiary, assessments, events, aids, followups, partners, history, dashboard] = await Promise.all([
    supabase.from("social_beneficiaries").select("id, number, full_name, category, team_member, phone, place, household_size, birth_year, guardian, notes").eq("id", row.beneficiary_id).maybeSingle(),
    supabase.from("social_assessments").select("id, scores, total, level, visited_on, visitors, notes, assessed_by_name, created_at").eq("case_id", caseId).order("created_at", { ascending: false }),
    supabase.from("social_case_events").select("id, action, note, actor_name, created_at").eq("case_id", caseId).order("created_at"),
    supabase.from("social_aids").select("id, number, kind, heading, currency, amount, description, mode, status, needs_pastor, decided_by_name, pastor_by_name, pastor_note, paid_by_name, paid_on, receipt, cosigned_by_name, created_at").eq("case_id", caseId).order("created_at", { ascending: false }),
    supabase.from("social_followups").select("id, due_on, done_on, note, done_by_name").eq("case_id", caseId).order("due_on"),
    supabase.from("social_partners").select("id, name").eq("organization_id", organizationId).eq("active", true).order("name"),
    supabase.from("social_cases").select("id, number, type, status, opened_on").eq("beneficiary_id", row.beneficiary_id).neq("id", caseId).order("opened_on", { ascending: false }).limit(10),
    supabase.rpc("social_dashboard", { p_organization_id: organizationId, p_year: Number(row.opened_on.slice(0, 4)) }),
  ]);
  return {
    row,
    beneficiary: beneficiary.data,
    assessments: assessments.data ?? [],
    events: events.data ?? [],
    aids: aids.data ?? [],
    followups: followups.data ?? [],
    partners: partners.data ?? [],
    history: history.data ?? [],
    board: (dashboard.data ?? null) as unknown as SocialDashboard | null,
  };
}
