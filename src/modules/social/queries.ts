import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { SocialDashboard, SocialFund, SocialTab, TeamPerson } from "./model";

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

  const [cases, beneficiaries, items, moves, budget, recurring, aids, partners, followups, setupOptions] = await Promise.all([
    read && wants("cases", "overview")
      ? (() => {
          let query = supabase.from("social_cases").select("id, number, beneficiary_id, type, priority, status, summary, opened_on, respond_by, follow_up_on").eq("organization_id", organizationId);
          if (filter.status === "open") query = query.in("status", ["registered", "assessed", "in_decision", "deferred", "granted", "paid"]);
          else if (filter.status === "followed") query = query.in("status", ["follow_up", "long_term"]);
          else if (filter.status === "closed") query = query.in("status", ["closed", "refused", "referred"]);
          return query.order("opened_on", { ascending: false }).limit(tab === "overview" ? 8 : 200);
        })()
      : Promise.resolve({ data: [] }),
    read && !wants("settings", "guide", "statement")
      ? supabase.from("social_beneficiaries").select("id, number, full_name, category, team_member, phone, place, household_size, birth_year, guardian, sex, family, school, sponsor, facility, notes, archived_at").eq("organization_id", organizationId).order("full_name").limit(1000)
      : Promise.resolve({ data: [] }),
    read && wants("store") ? supabase.from("social_stock_items").select("id, name, unit").eq("organization_id", organizationId).order("name") : Promise.resolve({ data: [] }),
    read && wants("store") ? supabase.from("social_stock_moves").select("id, item_id, direction, quantity, moved_on, donor, beneficiary_id, acknowledged, expires_on, note, recorded_by_name, value_amount, value_currency, wish, receipt_given, received_with, household, batch").eq("organization_id", organizationId).order("moved_on", { ascending: false }).limit(300) : Promise.resolve({ data: [] }),
    read && wants("budget", "overview", "report") ? supabase.from("social_budgets").select("year, total_usd, envelopes, rate, source").eq("organization_id", organizationId).eq("year", year).maybeSingle() : Promise.resolve({ data: null }),
    read && wants("budget") ? supabase.from("social_recurring").select("id, label, heading, currency, amount, months, day, beneficiary_ids").eq("organization_id", organizationId).eq("year", year).order("label") : Promise.resolve({ data: [] }),
    read && wants("budget", "overview")
      ? supabase.from("social_aids").select("id, number, case_id, recurring_id, beneficiary_id, kind, heading, currency, amount, description, mode, status, needs_pastor, decided_by_name, pastor_by_name, pastor_note, paid_by_name, paid_on, receipt, decision, requested_amount, comment, paid_to, acknowledged, cosigned_by_name, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: [] }),
    read && wants("people", "settings", "overview", "budget") ? supabase.from("social_partners").select("id, name, kind, contact, phone, services, terms, active").eq("organization_id", organizationId).order("name") : Promise.resolve({ data: [] }),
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
  const { data: row } = await supabase.from("social_cases").select("id, number, beneficiary_id, type, priority, status, summary, opened_on, respond_by, partner_id, follow_up_on, closed_on, recorded_by_name, reported_by, details, steps, danger_on, danger_note").eq("id", caseId).maybeSingle();
  if (!row) return null;
  const [beneficiary, assessments, events, aids, followups, partners, history, dashboard, visits, fund] = await Promise.all([
    supabase.from("social_beneficiaries").select("id, number, full_name, category, team_member, phone, place, household_size, birth_year, guardian, sex, family, school, sponsor, facility, notes").eq("id", row.beneficiary_id).maybeSingle(),
    supabase.from("social_assessments").select("id, scores, total, level, visited_on, visitors, notes, assessed_by_name, created_at").eq("case_id", caseId).order("created_at", { ascending: false }),
    supabase.from("social_case_events").select("id, action, note, actor_name, created_at").eq("case_id", caseId).order("created_at"),
    supabase.from("social_aids").select("id, number, kind, heading, currency, amount, description, mode, status, needs_pastor, decided_by_name, pastor_by_name, pastor_note, paid_by_name, paid_on, receipt, decision, requested_amount, comment, paid_to, acknowledged, cosigned_by_name, created_at").eq("case_id", caseId).order("created_at", { ascending: false }),
    supabase.from("social_followups").select("id, due_on, done_on, note, done_by_name").eq("case_id", caseId).order("due_on"),
    supabase.from("social_partners").select("id, name").eq("organization_id", organizationId).eq("active", true).order("name"),
    supabase.from("social_cases").select("id, number, type, status, opened_on").eq("beneficiary_id", row.beneficiary_id).neq("id", caseId).order("opened_on", { ascending: false }).limit(10),
    supabase.rpc("social_dashboard", { p_organization_id: organizationId, p_year: Number(row.opened_on.slice(0, 4)) }),
    supabase.from("social_visits").select("id, visited_on, place, visitors, observations, needs, recommended_priority, danger, recorded_by_name").eq("case_id", caseId).order("visited_on", { ascending: false }).order("created_at", { ascending: false }),
    supabase.rpc("social_fund", { p_organization_id: organizationId, p_year: Number(row.opened_on.slice(0, 4)) }),
  ]);
  const paidIds = (aids.data ?? []).filter((aid) => ["paid", "countersigned"].includes(aid.status)).map((aid) => aid.id);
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
    visits: visits.data ?? [],
    fund: (fund.data ?? null) as unknown as SocialFund | null,
    ...(await loadPaymentTrail(access, paidIds)),
  };
}

/** Receipt photos (without the pictures themselves) and later corrections of some payments. */
export async function loadPaymentTrail(access: MembersAccess, aidIds: string[]) {
  if (!access.supabase || aidIds.length === 0) return { files: [], changes: [] };
  const ids = aidIds.slice(0, 300);
  const [files, changes] = await Promise.all([
    access.supabase.from("social_aid_files").select("id, aid_id, name, added_by_name, created_at").in("aid_id", ids).order("created_at"),
    access.supabase.from("social_aid_changes").select("id, aid_id, field, old_value, new_value, changed_by_name, created_at").in("aid_id", ids).order("created_at", { ascending: false }),
  ]);
  return { files: files.data ?? [], changes: changes.data ?? [] };
}

/** The fund page: its room, the money received, the year's payments and the requests they answer. */
export async function loadFund(access: MembersAccess, year: number) {
  const db = access.supabase!;
  const org = access.organizationId!;
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const [fund, income, aids, cases] = await Promise.all([
    db.rpc("social_fund", { p_organization_id: org, p_year: year }),
    db.from("social_income").select("id, number, received_on, currency, amount, source, heading, note, donor, received_with, receipt_given, status, recorded_by, recorded_by_name, decided_by_name, decided_at, decision_note").eq("organization_id", org).or(`status.eq.pending,and(received_on.gte.${from},received_on.lte.${to})`).order("received_on", { ascending: false }).limit(1000),
    db.from("social_aids").select("id, number, case_id, beneficiary_id, kind, heading, currency, amount, description, mode, status, paid_by_name, paid_on, receipt, paid_to, acknowledged, cosigned_by_name").eq("organization_id", org).in("status", ["paid", "countersigned"]).gte("paid_on", from).lte("paid_on", to).order("paid_on", { ascending: false }).limit(2000),
    db.from("social_cases").select("id, type, opened_on").eq("organization_id", org).gte("opened_on", from).lte("opened_on", to).limit(2000),
  ]);
  const paid = aids.data ?? [];
  return { fund: (fund.data ?? null) as unknown as SocialFund | null, income: income.data ?? [], aids: paid, cases: cases.data ?? [], ...(await loadPaymentTrail(access, paid.map((aid) => aid.id))) };
}

/** Who was ever helped, for the list of those who never were. */
export async function loadHelped(access: MembersAccess) {
  const db = access.supabase!;
  const org = access.organizationId!;
  const [aids, moves] = await Promise.all([
    db.from("social_aids").select("beneficiary_id, status").eq("organization_id", org).in("status", ["paid", "countersigned"]).limit(5000),
    db.from("social_stock_moves").select("beneficiary_id, direction").eq("organization_id", org).eq("direction", "out").limit(5000),
  ]);
  return { aids: aids.data ?? [], moves: moves.data ?? [] };
}
export async function loadTeam(access: MembersAccess): Promise<TeamPerson[]> {
  const { data } = await access.supabase!.rpc("social_team", { p_organization_id: access.organizationId! });
  return (data ?? []) as unknown as TeamPerson[];
}

/** The year shown when none is asked: this one, or the next when only the next has a budget. */
export async function socialYear(access: MembersAccess, thisYear: number): Promise<number> {
  if (!access.supabase || !access.organizationId) return thisYear;
  const { data } = await access.supabase.from("social_budgets").select("year").eq("organization_id", access.organizationId).in("year", [thisYear, thisYear + 1]);
  const years = (data ?? []).map((row) => row.year);
  return !years.includes(thisYear) && years.includes(thisYear + 1) ? thisYear + 1 : thisYear;
}

/** What the schedule, registers, statement, calendar, report and on-call screens read. */
export async function loadSocialExtra(access: MembersAccess, year: number, month: string, tab: SocialTab, ministryId: string | null) {
  const empty = Promise.resolve({ data: [] as never[] });
  const db = access.supabase!;
  const org = access.organizationId!;
  const wants = (...tabs: SocialTab[]) => tabs.includes(tab);
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const calendar = wants("overview", "calendar");
  const recurringOf = (value: number) => db.from("social_recurring").select("id, label, heading, currency, amount, months, day, beneficiary_ids").eq("organization_id", org).eq("year", value).order("label");
  const firstYear = calendar && tab === "calendar" ? Number(month.slice(0, 4)) : year;
  const [recurring, nextRecurring, dueAids, registers, reviews, audits, oncall, visits, openCases, statement, signature, report, yearCases, yearVisits, yearAids, categories, team, dangers, sheets, signed] = await Promise.all([
    wants("overview", "calendar", "budget", "report") ? recurringOf(firstYear) : empty,
    calendar ? recurringOf(firstYear + 1) : empty,
    wants("budget") ? db.from("social_aids").select("recurring_id, due_on, status").eq("organization_id", org).not("due_on", "is", null).gte("due_on", from).lte("due_on", to) : empty,
    wants("registers", "overview", "calendar", "report") ? db.from("social_register_entries").select("id, register, beneficiary_id, started_on, review_on, ended_on, exit_reason, criteria, notes").eq("organization_id", org).order("review_on").limit(1000) : empty,
    wants("registers") ? db.from("social_register_reviews").select("entry_id, kept, note, reviewed_by_name, created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(1000) : empty,
    wants("registers", "report") ? db.from("social_register_audits").select("month, entries, done_by_name, created_at").eq("organization_id", org).order("month", { ascending: false }).limit(60) : empty,
    wants("overview", "oncall") ? db.from("social_oncall").select("week_start, name, phone").eq("organization_id", org).order("week_start", { ascending: false }).limit(60) : empty,
    calendar ? db.from("social_followups").select("case_id, due_on").eq("organization_id", org).is("done_on", null).limit(500) : empty,
    calendar ? db.from("social_cases").select("id, number, type, status, beneficiary_id, respond_by, details").eq("organization_id", org).not("status", "in", "(closed,refused,referred)").limit(500) : empty,
    wants("statement") ? db.rpc("social_statement", { p_organization_id: org, p_month: `${month}-01` }) : Promise.resolve({ data: null }),
    wants("statement") ? db.from("social_statements").select("counted_usd, counted_cdf, treasurer_name, treasurer_at, lead_name, lead_at").eq("organization_id", org).eq("month", `${month}-01`).maybeSingle() : Promise.resolve({ data: null }),
    wants("report") ? db.from("social_reports").select("texts").eq("organization_id", org).eq("year", year).maybeSingle() : Promise.resolve({ data: null }),
    wants("report") ? db.from("social_cases").select("id, type, status, priority, beneficiary_id, opened_on").eq("organization_id", org).gte("opened_on", from).lte("opened_on", to).limit(1000) : empty,
    wants("report") ? db.from("social_assessments").select("case_id, visited_on").eq("organization_id", org).gte("created_at", from).limit(1000) : empty,
    wants("report") ? db.from("social_aids").select("case_id, created_at").eq("organization_id", org).not("case_id", "is", null).gte("created_at", from).order("created_at").limit(1000) : empty,
    wants("report") ? db.from("social_beneficiaries").select("id, category, school").eq("organization_id", org).limit(1000) : empty,
    wants("oncall") && ministryId ? db.from("ministry_members").select("person:persons(first_name, last_name)").eq("ministry_id", ministryId).is("left_on", null) : empty,
    wants("overview") ? db.from("social_cases").select("id, number, beneficiary_id, danger_on, danger_note").eq("organization_id", org).not("danger_on", "is", null).order("danger_on") : empty,
    wants("report") ? db.from("social_visits").select("case_id, visited_on").eq("organization_id", org).gte("visited_on", from).limit(1000) : empty,
    wants("report") ? db.from("social_statements").select("month").eq("organization_id", org).not("lead_at", "is", null).gte("month", from).lte("month", to) : empty,
  ]);
  return {
    recurring: recurring.data ?? [],
    nextRecurring: nextRecurring.data ?? [],
    dueAids: dueAids.data ?? [],
    registers: registers.data ?? [],
    reviews: reviews.data ?? [],
    audits: audits.data ?? [],
    oncall: oncall.data ?? [],
    visits: visits.data ?? [],
    openCases: openCases.data ?? [],
    caseNames: new Map((openCases.data ?? []).map((row) => [row.id, row.number])),
    statement: statement.data as unknown,
    signature: signature.data,
    report: report.data,
    yearCases: yearCases.data ?? [],
    yearVisits: [...(yearVisits.data ?? []), ...(sheets.data ?? [])],
    dangers: dangers.data ?? [],
    yearAids: yearAids.data ?? [],
    categories: categories.data ?? [],
    team: (team.data ?? []).map((row) => { const person = row.person as unknown as { first_name: string; last_name: string } | null; return person ? `${person.last_name} ${person.first_name}` : ""; }).filter(Boolean),
    signedMonths: (signed.data ?? []).length,
  };
}
