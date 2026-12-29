import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { connection } from "next/server";
import { DEFAULT_THRESHOLDS, PAGE_SIZE, type GivingStatement, type Receipt, type BudgetReport, type EntryStatus, type FinanceDashboard, type FinanceReport, type ProjectReport, type Thresholds, type GiftDesk, type SupplierPayment } from "./model";
import { trendOf, trendYear, type Book, type Grid, type PlanSource, type Trend } from "./book";
import { lookupOrganization } from "@/services/supabase/lookups";

export async function loadFinanceDashboard(access: MembersAccess, from: string, to: string): Promise<FinanceDashboard | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data } = await access.supabase.rpc("fin_dashboard", { p_organization_id: access.organizationId, p_from: from, p_to: to });
  return (data as unknown as FinanceDashboard | null) ?? null;
}

export async function loadAccounts(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("fin_accounts").select("id, name, kind").eq("organization_id", access.organizationId).is("archived_at", null).order("created_at");
  return data ?? [];
}

export interface EntryFilter {
  q?: string;
  direction?: "in" | "out";
  accountId?: string;
  status?: EntryStatus;
  month?: string;
  page: number;
}

/** One page of the journal, newest first, with the total for the pager. */
export async function loadEntries(access: MembersAccess, filter: EntryFilter) {
  if (!access.supabase || !access.organizationId) return { rows: [], total: 0 };
  let query = access.supabase
    .from("fin_entries")
    .select("id, entry_date, direction, currency, amount, category, rubric, item_label, note, status, account_id, entered_by, entered_by_name, validated_by_name, unjustified, source, payment_method, payment_provider, payment_reference, receipt_number, person_id, explanation, explained_on, explained_by, transfer_group, collection_id", { count: "exact" })
    .eq("organization_id", access.organizationId);
  if (filter.direction) query = query.eq("direction", filter.direction);
  if (filter.accountId) query = query.eq("account_id", filter.accountId);
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.month) {
    const [year, month] = filter.month.split("-").map(Number);
    const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
    query = query.gte("entry_date", `${filter.month}-01`).lt("entry_date", next);
  }
  if (filter.q) {
    const term = filter.q.replace(/[%_,()]/g, " ").trim();
    if (term) query = query.or(`note.ilike.%${term}%,category.ilike.%${term}%,item_label.ilike.%${term}%`);
  }
  const start = (filter.page - 1) * PAGE_SIZE;
  const { data, count } = await query.order("entry_date", { ascending: false }).order("created_at", { ascending: false }).range(start, start + PAGE_SIZE - 1);
  return { rows: data ?? [], total: count ?? 0 };
}

/** The last income sheets with what each one brought in and what still waits. */
export async function loadCollections(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data: sheets } = await access.supabase
    .from("fin_collections")
    .select("id, received_on, occasion, witness, handed_by, account_id, recorded_by, recorded_by_name, attendance, remark, cancelled_on, cancelled_by_name, cancelled_detail")
    .eq("organization_id", access.organizationId)
    .order("received_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(12);
  if (!sheets || sheets.length === 0) return [];
  const { data: entries } = await access.supabase
    .from("fin_entries")
    .select("collection_id, currency, amount, status, category")
    .in("collection_id", sheets.map((sheet) => sheet.id));
  return sheets.map((sheet) => {
    const own = (entries ?? []).filter((entry) => entry.collection_id === sheet.id);
    const sum = (currency: string) => own.filter((entry) => entry.currency === currency && entry.status !== "rejected").reduce((total, entry) => total + Number(entry.amount), 0);
    return { ...sheet, usd: sum("USD"), cdf: sum("CDF"), lines: own.length, detail: own.map((entry) => ({ category: entry.category, currency: entry.currency, amount: Number(entry.amount) })), pending: own.filter((entry) => entry.status === "pending").length, rejected: own.filter((entry) => entry.status === "rejected").length };
  });
}

export async function loadThresholds(access: MembersAccess): Promise<Thresholds> {
  if (!access.supabase || !access.organizationId) return DEFAULT_THRESHOLDS;
  const { data } = await access.supabase.from("fin_settings").select("usd_low, usd_high, cdf_low, cdf_high").eq("organization_id", access.organizationId).maybeSingle();
  return data ? { usd_low: Number(data.usd_low), usd_high: Number(data.usd_high), cdf_low: Number(data.cdf_low), cdf_high: Number(data.cdf_high) } : DEFAULT_THRESHOLDS;
}

/** Opens the requests of scheduled costs that fall due within two days, then returns the latest requests with their history. */
export async function loadRequests(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  await access.supabase.rpc("fin_generate_due", { p_organization_id: access.organizationId });
  const { data: requests } = await access.supabase
    .from("fin_requests")
    .select("id, reference, kind, rubric, subject, beneficiary, currency, amount, due_on, justification, auto, circuit, step, round, status, requested_by_name, reject_reason, paid_on, account_id, created_at, activity_id, recurring_item_id, grid_on")
    .eq("organization_id", access.organizationId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (!requests || requests.length === 0) return [];
  const ids = requests.map((request) => request.id);
  const [{ data: events }, { data: files }] = await Promise.all([access.supabase
    .from("fin_request_events")
    .select("request_id, action, step_code, actor, actor_name, note, round, created_at")
    .in("request_id", ids)
    .order("created_at"),
    access.supabase.from("fin_request_files").select("id, request_id, name, added_by_name, created_at").in("request_id", ids).order("created_at"),
  ]);
  return requests.map((request) => ({
    ...request,
    amount: Number(request.amount),
    events: (events ?? []).filter((event) => event.request_id === request.id),
    files: (files ?? []).filter((file) => file.request_id === request.id),
  }));
}
export type RequestRow = Awaited<ReturnType<typeof loadRequests>>[number];

export async function loadRecurringItems(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("fin_recurring_items")
    .select("id, label, rubric, expense_kind, currency, amount, frequency, starts_on, active, account_id, yearly_change")
    .eq("organization_id", access.organizationId)
    .order("active", { ascending: false })
    .order("label");
  return (data ?? []).map((item) => ({ ...item, amount: Number(item.amount), yearly_change: (item.yearly_change ?? {}) as Record<string, number> }));
}

/** The latest transfers and exchanges, one row per operation (its outgoing and incoming side). */
export async function loadTransfers(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("fin_entries")
    .select("id, transfer_group, entry_date, direction, currency, amount, account_id, status, entered_by, entered_by_name, note, created_at")
    .eq("organization_id", access.organizationId)
    .not("transfer_group", "is", null)
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(80);
  const groups = new Map<string, NonNullable<typeof data>>();
  for (const entry of data ?? []) groups.set(entry.transfer_group!, [...(groups.get(entry.transfer_group!) ?? []), entry]);
  return [...groups.values()].flatMap((pair) => {
    const out = pair.find((entry) => entry.direction === "out");
    const into = pair.find((entry) => entry.direction === "in");
    return out && into ? [{ out, into }] : [];
  });
}

export async function loadLatestRate(access: MembersAccess): Promise<number | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data } = await access.supabase.from("fin_exchange_rates").select("cdf_per_usd").eq("organization_id", access.organizationId).order("effective_on", { ascending: false }).limit(1).maybeSingle();
  return data ? Number(data.cdf_per_usd) : null;
}

export async function loadBudgetReport(access: MembersAccess, year: number): Promise<BudgetReport | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data } = await access.supabase.rpc("fin_budget_report", { p_organization_id: access.organizationId, p_year: year });
  return (data as unknown as BudgetReport | null) ?? null;
}

export async function loadFinanceReport(access: MembersAccess, from: string, to: string): Promise<FinanceReport | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data } = await access.supabase.rpc("fin_report", { p_organization_id: access.organizationId, p_from: from, p_to: to });
  return (data as unknown as FinanceReport | null) ?? null;
}

export async function loadProjects(access: MembersAccess): Promise<ProjectReport[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("fin_projects_report", { p_organization_id: access.organizationId });
  return (data as unknown as ProjectReport[] | null) ?? [];
}

export async function loadClosings(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("fin_closings")
    .select("month, status, closed_by_name, closed_at, reopened_by_name, reopened_at, reopen_reason, income_usd, expense_usd")
    .eq("organization_id", access.organizationId)
    .order("month", { ascending: false })
    .limit(36);
  return data ?? [];
}

/** How many entries still wait for validation in each month (YYYY-MM). */
export async function loadPendingByMonth(access: MembersAccess): Promise<Map<string, number>> {
  const months = new Map<string, number>();
  if (!access.supabase || !access.organizationId) return months;
  const { data } = await access.supabase.from("fin_entries").select("entry_date").eq("organization_id", access.organizationId).eq("status", "pending").limit(2000);
  for (const row of data ?? []) months.set(row.entry_date.slice(0, 7), (months.get(row.entry_date.slice(0, 7)) ?? 0) + 1);
  return months;
}

export async function loadCounts(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("fin_counts")
    .select("id, account_id, counted_on, currency, counted, expected, witness, note, status, counted_by, counted_by_name, validated_by_name, bills, regularised_on, regularised_by")
    .eq("organization_id", access.organizationId)
    .order("counted_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(30);
  return (data ?? []).map((row) => ({ ...row, counted: Number(row.counted), expected: Number(row.expected) }));
}

const AUDIT_TABLES = ["fin_entries", "fin_requests", "fin_collections", "fin_recurring_items", "fin_budget_lines", "fin_projects", "fin_pledges", "fin_accounts", "fin_exchange_rates", "fin_settings", "fin_closings", "fin_counts", "fin_report_comments", "fin_team"];
/** One page of the audit trail of the finance tables, newest first, with the names of those who acted. */
export async function loadFinanceAudit(access: MembersAccess, page: number) {
  if (!access.supabase || !access.organizationId) return { rows: [], total: 0 };
  const from = (page - 1) * PAGE_SIZE;
  const { data, count } = await access.supabase
    .from("audit_logs")
    .select("id, occurred_at, action, table_name, actor_profile_id, changed_columns, new_values, old_values", { count: "estimated" })
    .eq("organization_id", access.organizationId)
    .in("table_name", AUDIT_TABLES)
    .order("occurred_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  const actors = [...new Set((data ?? []).map((row) => row.actor_profile_id).filter((id): id is string => Boolean(id)))];
  const { data: profiles } = actors.length > 0 ? await access.supabase.from("profiles").select("id, display_name").in("id", actors) : { data: [] };
  const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.display_name]));
  return { rows: (data ?? []).map((row) => ({ ...row, actor_name: row.actor_profile_id ? (names.get(row.actor_profile_id) ?? null) : null })), total: count ?? 0 };
}

export async function findGivers(access: MembersAccess, query: string) {
  if (!access.supabase || !access.organizationId || query.trim().length < 2) return [];
  const { data } = await access.supabase.rpc("fin_find_givers", { p_organization_id: access.organizationId, p_query: query.trim() });
  return data ?? [];
}

export async function loadRecentGifts(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("fin_recent_gifts", { p_organization_id: access.organizationId });
  return (data ?? []).map((row) => ({ ...row, amount: Number(row.amount) }));
}

export async function loadGivingStatement(access: MembersAccess, personId: string, year: number): Promise<GivingStatement | null> {
  if (!access.supabase) return null;
  const { data } = await access.supabase.rpc("fin_giving_statement", { p_person: personId, p_year: year });
  return (data as unknown as GivingStatement | null) ?? null;
}

export async function loadReceipt(supabase: NonNullable<MembersAccess["supabase"]>, entryId: string): Promise<Receipt | null> {
  const { data } = await supabase.rpc("fin_receipt", { p_entry: entryId });
  return (data as unknown as Receipt | null) ?? null;
}

/** The signed-in member's own giving for a year, and one of their receipts when asked. */
export async function loadMyGiving(churchSlug: string, year: number, receiptId: string | null) {
  await connection();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { state: "preview" } as const;
  const [{ data: claims }, { data: organizations }] = await Promise.all([supabase.auth.getClaims(), lookupOrganization(churchSlug)]);
  const userId = claims?.claims.sub;
  const organizationId = organizations?.[0]?.id;
  if (!userId || !organizationId) return { state: "signedOut" } as const;
  const { data: person } = await supabase.from("persons").select("id").eq("organization_id", organizationId).eq("profile_id", userId).is("archived_at", null).maybeSingle();
  if (!person) return { state: "noRecord" } as const;
  const [{ data: statement }, receipt] = await Promise.all([
    supabase.rpc("fin_giving_statement", { p_person: person.id, p_year: year }),
    receiptId ? loadReceipt(supabase, receiptId) : Promise.resolve(null),
  ]);
  return { state: "ready", statement: (statement as unknown as GivingStatement | null) ?? null, receipt } as const;
}

/** Where the reader can send a gift, and the gifts they declared that are not confirmed yet. */
export async function loadGiftDesk(access: MembersAccess): Promise<GiftDesk | null> {
  if (!access.supabase || !access.organizationId || !access.userId) return null;
  const { data, error } = await access.supabase.rpc("my_gift_desk", { p_organization_id: access.organizationId });
  if (error) console.error("[finance] gift desk", error.code, error.message);
  return (data as unknown as GiftDesk | null) ?? null;
}

/** Every mobile money number of the church, with its local church. */
export async function loadMobileNumbers(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return { numbers: [], branches: [] };
  const [{ data: numbers }, { data: branches }] = await Promise.all([
    access.supabase.from("fin_mobile_numbers").select("id, branch_id, provider, phone, holder, is_active, updated_at").eq("organization_id", access.organizationId).order("provider"),
    access.supabase.from("branches").select("id, name, is_headquarters").eq("organization_id", access.organizationId).is("archived_at", null).order("is_headquarters", { ascending: false }).order("name"),
  ]);
  return { numbers: numbers ?? [], branches: branches ?? [] };
}

export async function loadUncleared(access: MembersAccess, accountId: string, currency: string, until: string) {
  if (!access.supabase) return { entries: [], book: 0 };
  const [{ data: entries }, { data: book }] = await Promise.all([
    access.supabase.rpc("fin_uncleared", { p_account: accountId, p_currency: currency, p_until: until }),
    access.supabase.rpc("fin_book_balance", { p_account: accountId, p_currency: currency, p_until: until }),
  ]);
  return { entries: (entries ?? []).map((entry) => ({ ...entry, amount: Number(entry.amount) })), book: Number(book ?? 0) };
}

export async function loadReconciliations(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase
    .from("fin_reconciliations")
    .select("id, account_id, currency, statement_date, statement_balance, book_balance, cleared_balance, difference, note, status, prepared_by, prepared_by_name, validated_by_name, created_at")
    .eq("organization_id", access.organizationId)
    .order("statement_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(30);
  return (data ?? []).map((row) => ({ ...row, statement_balance: Number(row.statement_balance), book_balance: Number(row.book_balance), cleared_balance: Number(row.cleared_balance), difference: Number(row.difference) }));
}

/** Every cash box with its balances at `to` and what came in and went out since `from`. */
export async function loadAccountsOverview(access: MembersAccess, from: string, to: string) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("fin_accounts_overview", { p_organization_id: access.organizationId, p_from: from, p_to: to });
  return data ?? [];
}

export async function loadRates(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("fin_exchange_rates").select("id, effective_on, cdf_per_usd").eq("organization_id", access.organizationId).order("effective_on", { ascending: false });
  return (data ?? []).map((row) => ({ ...row, cdf_per_usd: Number(row.cdf_per_usd) }));
}

export async function loadBranchChoices(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("branches").select("id, name").eq("organization_id", access.organizationId).is("archived_at", null).order("is_headquarters", { ascending: false }).order("name");
  return data ?? [];
}

/** The movements of one cash box over a period, newest first. */
export async function loadAccountMovements(access: MembersAccess, accountId: string, from: string, to: string, currency?: string) {
  if (!access.supabase || !access.organizationId) return { rows: [], total: 0 };
  let query = access.supabase
    .from("fin_entries")
    .select("id, entry_date, direction, currency, amount, category, note, status", { count: "exact" })
    .eq("organization_id", access.organizationId)
    .eq("account_id", accountId)
    .gte("entry_date", from)
    .lte("entry_date", to);
  if (currency) query = query.eq("currency", currency);
  const { data, count } = await query.order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  return { rows: data ?? [], total: count ?? 0 };
}

export async function loadSupplierSchedule(access: MembersAccess): Promise<SupplierPayment[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("fin_supplier_schedule", { p_organization_id: access.organizationId });
  return (data ?? []).map((row) => ({ ...row, amount: Number(row.amount), request_amount: row.request_amount === null ? null : Number(row.request_amount) }));
}

/** Names only: logistics chooses a cash box without seeing what it holds. */
export async function loadAccountNames(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("fin_account_names", { p_organization_id: access.organizationId });
  return data ?? [];
}

const EMPTY_BOOK: Book = { allowed: false, rate: null, cells: [], days: [], tops: [], largest: [], unexplained: [], explained: [], items: {}, committed: [], balances: [], line: [] };
/** The validated books of a period, grouped the way the budget and the report need them. */
export async function loadBook(access: MembersAccess, from: string, to: string): Promise<Book> {
  if (!access.supabase || !access.organizationId || to < from) return EMPTY_BOOK;
  const { data, error } = await access.supabase.rpc("fin_book", { p_organization_id: access.organizationId, p_from: from, p_to: to });
  if (error) console.error("[finance] book", error.code, error.message);
  return (data as unknown as Book | null) ?? EMPTY_BOOK;
}

/** First and last day of the validated journal. */
export async function loadJournalSpan(access: MembersAccess): Promise<{ first: string | null; last: string | null }> {
  if (!access.supabase || !access.organizationId) return { first: null, last: null };
  const edge = (ascending: boolean) => access.supabase!.from("fin_entries").select("entry_date").eq("organization_id", access.organizationId!).eq("status", "validated").neq("category", "Solde d'ouverture").order("entry_date", { ascending }).limit(1).maybeSingle();
  const [first, last] = await Promise.all([edge(true), edge(false)]);
  return { first: first.data?.entry_date ?? null, last: last.data?.entry_date ?? null };
}

/** Everything the budget of these years is worked out from. */
export async function loadPlanSource(access: MembersAccess, years: number[], today: string): Promise<{ source: PlanSource; span: { first: string | null; last: string | null }; seen: { proposed: number; count: number } }> {
  const empty = { source: { lines: [], items: [], activities: [], projects: [], trends: new Map<number, Trend>(), rate: 0, today }, span: { first: null, last: null }, seen: { proposed: 0, count: 0 } };
  if (!access.supabase || !access.organizationId) return empty;
  const wanted = [...new Set(years)].slice(0, 12);
  const span = await loadJournalSpan(access);
  const edge = (day: string | null) => (day ? Number(day.slice(0, 4)) : null);
  const bases = new Map(wanted.flatMap((year) => { const base = trendYear(year, edge(span.first), edge(span.last)); return base === null ? [] : [[year, base] as const]; }));
  const [lines, items, projects, rate, activities, books] = await Promise.all([
    access.supabase.from("fin_budget_lines").select("year, direction, line_key, amount, months").eq("organization_id", access.organizationId).in("year", wanted),
    loadRecurringItems(access),
    access.supabase.from("fin_projects").select("id, name, target_amount, currency, starts_on, ends_on").eq("organization_id", access.organizationId).order("created_at"),
    loadLatestRate(access),
    Promise.all(wanted.map((year) => access.supabase!.rpc("act_budget", { p_organization_id: access.organizationId!, p_year: year }))),
    Promise.all([...new Set(bases.values())].map(async (year) => [year, trendOf((await loadBook(access, `${year}-01-01`, `${year}-12-31`)).cells, year, today)] as const)),
  ]);
  const trends = new Map(books);
  const planned = activities.flatMap((result) => result.data ?? []);
  return {
    span,
    seen: { proposed: planned.filter((row) => row.proposed).length, count: planned.length },
    source: {
      lines: (lines.data ?? []).map((row) => ({ year: row.year, direction: row.direction === "in" ? "in" : "out", key: row.line_key, amount: Number(row.amount), months: row.months?.map(Number) ?? null })),
      items,
      activities: planned.map((row) => ({ id: row.id, title: row.title, starts_on: row.starts_on, expense: Number(row.expense), income: Number(row.income) })),
      projects: (projects.data ?? []).map((row) => ({ id: row.id, name: row.name, target: Number(row.target_amount), currency: row.currency, starts_on: row.starts_on, ends_on: row.ends_on })),
      trends: new Map([...bases].map(([year, base]) => [year, trends.get(base) ?? new Map()])),
      rate: rate ?? 0,
      today,
    },
  };
}

/** Paid and committed for each activity, in dollars. */
export async function loadActivitySpending(access: MembersAccess): Promise<Map<string, number>> {
  const spent = new Map<string, number>();
  if (!access.supabase || !access.organizationId) return spent;
  const { data } = await access.supabase.rpc("act_finance", { p_organization_id: access.organizationId });
  for (const row of data ?? []) if (row.status !== "rejected") spent.set(row.activity_id, (spent.get(row.activity_id) ?? 0) + Number(row.usd));
  return spent;
}

export async function loadReportComments(access: MembersAccess, from: string, to: string) {
  if (!access.supabase || !access.organizationId) return new Map<string, { body: string; by: string | null }>();
  const { data } = await access.supabase.from("fin_report_comments").select("line_key, body, written_by_name").eq("organization_id", access.organizationId).eq("from_on", from).eq("to_on", to);
  return new Map((data ?? []).map((row) => [row.line_key, { body: row.body, by: row.written_by_name }]));
}

export async function loadGrid(access: MembersAccess, accountId: string, month: string, currency: string): Promise<Grid | null> {
  if (!access.supabase) return null;
  const { data } = await access.supabase.rpc("fin_grid", { p_account: accountId, p_month: `${month}-01`, p_currency: currency });
  return (data as unknown as Grid | null) ?? null;
}

export async function loadTeam(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return { posts: [], roles: [] };
  const [{ data: posts }, { data: roles }] = await Promise.all([
    access.supabase.from("fin_team").select("id, post, holder, duty, phone, duties, reports_to, active, position").eq("organization_id", access.organizationId).order("position").order("created_at"),
    access.supabase.rpc("fin_team_rights", { p_organization_id: access.organizationId }),
  ]);
  return { posts: posts ?? [], roles: (roles ?? []) as unknown as { code: string; name: Record<string, string>; rights: string[]; people: string[] }[] };
}

/** Requests waiting for a signature or a payment, for the to-do list of the overview. */
export async function loadOpenRequests(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.from("fin_requests").select("id, status, circuit, step, round, recurring_item_id, due_on").eq("organization_id", access.organizationId).in("status", ["in_progress", "authorized"]).limit(500);
  if (!data || data.length === 0) return [];
  const { data: signed } = await access.supabase.from("fin_request_events").select("request_id, round, actor").in("request_id", data.map((row) => row.id)).eq("action", "approved");
  return data.map((row) => ({ ...row, signedBy: (signed ?? []).filter((event) => event.request_id === row.id && event.round === row.round).map((event) => event.actor) }));
}

export interface SocialTotals {
  budget_usd: number | null;
  spent_usd: number;
  payments: number;
  by_heading: Record<string, number>;
  fund_account: string | null;
  balance_usd: number | null;
  balance_cdf: number | null;
}
/** Totals of the social department for Finances: never a name nor a case. */
export async function loadSocialTotals(access: MembersAccess, year: number): Promise<SocialTotals | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data } = await access.supabase.rpc("social_totals", { p_organization_id: access.organizationId, p_year: year });
  return (data ?? null) as unknown as SocialTotals | null;
}
