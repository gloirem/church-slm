/** Division 07: shared rules of the finance screens. No database access here. */

export const INCOME_CATEGORIES = ["Dîme", "Offrande", "Action de grâce", "Offrande spéciale", "Construction", "Offrande spéciale construction", "Don", "Autre contribution"] as const;
export const EXPENSE_CATEGORIES = ["Coût fixe", "Dépense courante", "Dépense ponctuelle"] as const;
export const RUBRICS = ["fixes", "dimes", "dpast", "social", "culte", "logis", "admin", "prog", "constr", "autres"] as const;
export type Rubric = (typeof RUBRICS)[number];
export const isRubric = (value: unknown): value is Rubric => typeof value === "string" && (RUBRICS as readonly string[]).includes(value);
export const ENTRY_STATUSES = ["pending", "validated", "rejected"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];
export const isEntryStatus = (value: unknown): value is EntryStatus => typeof value === "string" && (ENTRY_STATUSES as readonly string[]).includes(value);
export const CURRENCIES = ["USD", "CDF"] as const;
export const PERIODS = ["month", "quarter", "year", "all"] as const;
export type Period = (typeof PERIODS)[number];
export const isPeriod = (value: unknown): value is Period => typeof value === "string" && (PERIODS as readonly string[]).includes(value);
export const PAGE_SIZE = 50;

/** First and last day of a period ending today (ISO dates). "all" starts in 2000. */
export function periodRange(period: Period, today: string): { from: string; to: string } {
  const [year, month] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (period === "month") return { from: `${year}-${pad(month)}-01`, to: today };
  if (period === "quarter") return { from: `${year}-${pad(Math.floor((month - 1) / 3) * 3 + 1)}-01`, to: today };
  if (period === "year") return { from: `${year}-01-01`, to: today };
  return { from: "2000-01-01", to: today };
}

/** What the finance dashboard function returns. */
export interface FinanceDashboard {
  allowed: boolean;
  income_usd: number;
  expense_usd: number;
  entries: number;
  pending: number;
  unjustified_usd: number;
  cash_usd: number;
  accounts: { id: string; name: string; kind: string; usd: number; cdf: number }[];
  months: { month: string; income: number; expense: number }[];
  income_by_category: { label: string; usd: number }[];
  expense_by_rubric: { label: string; usd: number }[];
  budget: { direction: "in" | "out"; key: string; amount: number }[];
  projects: { id: string; name: string; target: number; currency: "USD" | "CDF"; progress: number; status: string; pledged: number; collected_usd: number }[];
  recent: { id: string; entry_date: string; direction: "in" | "out"; currency: "USD" | "CDF"; amount: number; category: string; note: string | null }[];
}

/** Keeps the largest slices and groups the rest, so a ring never has more than `max` parts. */
export function topSlices<T extends { label: string; value: number }>(slices: T[], max: number, otherLabel: string): { label: string; value: number }[] {
  const sorted = [...slices].filter((slice) => slice.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= max) return sorted;
  const kept = sorted.slice(0, max - 1);
  return [...kept, { label: otherLabel, value: sorted.slice(max - 1).reduce((sum, slice) => sum + slice.value, 0) }];
}

export interface ImportSummary {
  entries: number;
  accounts: number;
  projects: number;
  pledges: number;
  recurring: number;
  budgetYears: number;
  from: string | null;
  to: string | null;
}

/**
 * Reads the saved state out of the earlier finance tool's file: either the
 * whole page (the data sits in its `seed` block) or a plain JSON export.
 * Returns null when the text is neither.
 */
export function extractFinanceState(text: string): Record<string, unknown> | null {
  let raw = text.trim();
  if (raw.startsWith("<")) {
    const match = /<script[^>]*id=["']seed["'][^>]*>([\s\S]*?)<\/script>/i.exec(raw);
    if (!match) return null;
    raw = match[1];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const state = parsed && typeof parsed === "object" && "S" in parsed ? (parsed as { S: unknown }).S : parsed;
    if (!state || typeof state !== "object") return null;
    const record = state as Record<string, unknown>;
    return Array.isArray(record.tx) && Array.isArray(record.caisses) ? record : null;
  } catch {
    return null;
  }
}

export function summarizeFinanceState(state: Record<string, unknown>): ImportSummary {
  const list = (key: string) => (Array.isArray(state[key]) ? (state[key] as unknown[]) : []);
  const dates = list("tx")
    .map((entry) => (entry && typeof entry === "object" ? (entry as { date?: unknown }).date : null))
    .filter((date): date is string => typeof date === "string")
    .sort();
  return {
    entries: list("tx").length,
    accounts: list("caisses").length,
    projects: list("projets").length,
    pledges: list("subs").length,
    recurring: list("items").length,
    budgetYears: state.budget && typeof state.budget === "object" ? Object.keys(state.budget).length : 0,
    from: dates[0] ?? null,
    to: dates[dates.length - 1] ?? null,
  };
}

/** Occasions of an income sheet, stored in French as in the church's earlier tool. */
export const OCCASIONS = ["Culte du dimanche", "Culte de semaine", "Veillée de prière", "Culte spécial", "Hors culte", "Autre"] as const;
export const OCCASION_KEYS = ["sunday", "weekday", "vigil", "special", "outside", "other"] as const;
export const occasionKey = (value: string) => OCCASION_KEYS[(OCCASIONS as readonly string[]).indexOf(value)] ?? "other";
/** The five categories shown first on an income sheet; the others sit behind "more". */
export const MAIN_INCOME = ["Dîme", "Offrande", "Action de grâce", "Construction", "Autre contribution"] as const;

export const REQUEST_STATUSES = ["in_progress", "authorized", "paid", "rejected"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const isRequestStatus = (value: unknown): value is RequestStatus => typeof value === "string" && (REQUEST_STATUSES as readonly string[]).includes(value);
export const REQUEST_FILTERS = ["mine", "in_progress", "authorized", "paid", "rejected", "all"] as const;
export type RequestFilter = (typeof REQUEST_FILTERS)[number];
export const isRequestFilter = (value: unknown): value is RequestFilter => typeof value === "string" && (REQUEST_FILTERS as readonly string[]).includes(value);
/** Step codes of the approval circuit and the permission each one needs. */
export const STEP_KEYS = ["verify", "pastoral", "council", "countersign"] as const;
export const STEP_PERMISSIONS = ["finance.validate", "finance.approve", "finance.authorize", "finance.authorize"] as const;
export const DEFAULT_THRESHOLDS = { usd_low: 50, usd_high: 1000, cdf_low: 150000, cdf_high: 3000000 };
export type Thresholds = typeof DEFAULT_THRESHOLDS;

/** The circuit a request of this amount follows: verification only, the usual three steps, or four with a counter-signature. */
export function circuitFor(amount: number, currency: string, thresholds: Thresholds = DEFAULT_THRESHOLDS): number[] {
  const low = currency === "USD" ? thresholds.usd_low : thresholds.cdf_low;
  const high = currency === "USD" ? thresholds.usd_high : thresholds.cdf_high;
  return amount < low ? [0] : amount >= high ? [0, 1, 2, 3] : [0, 1, 2];
}

export const FREQUENCIES = ["hebdo", "mensuel", "trimestriel", "annuel"] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const isFrequency = (value: unknown): value is Frequency => typeof value === "string" && (FREQUENCIES as readonly string[]).includes(value);
export const EXPENSE_KINDS = ["fixe", "courante"] as const;

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
/** Adds months the way the database does: the day is kept, or pulled back to the month's last day. */
function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}
/** Due dates of a scheduled cost between two ISO dates, both included. */
export function occurrences(item: { starts_on: string; frequency: string }, from: string, to: string): string[] {
  const step = item.frequency === "trimestriel" ? 3 : item.frequency === "annuel" ? 12 : 1;
  const dates: string[] = [];
  for (let k = 0; k < 3000; k += 1) {
    const date = item.frequency === "hebdo" ? addDays(item.starts_on, 7 * k) : addMonths(item.starts_on, k * step);
    if (date > to) break;
    if (date >= from) dates.push(date);
  }
  return dates;
}

/** Reads an amount typed with spaces or a decimal comma. Null when it is not a positive amount. */
export function parseAmount(text: string | undefined): number | null {
  const cleaned = (text ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return value > 0 && value <= 1e11 ? value : null;
}

/** Income lines of the yearly budget, as in the church's earlier tool. */
export const BUDGET_INCOME = ["Dîme", "Offrande", "Action de grâce", "Construction", "Autre contribution"] as const;
/** Expense headings budgeted by hand. Fixed costs come from the scheduled costs; the tithe of tithes is 10 % of tithes and offerings. */
export const BUDGET_EXPENSE = ["dpast", "social", "culte", "logis", "admin", "prog", "constr", "autres"] as const;
export const TITHE_OF_TITHES = 0.1;

export interface BudgetReport {
  allowed: boolean;
  lines: { direction: "in" | "out"; key: string; amount: number }[];
  income: { key: string; usd: number }[];
  expense: { key: string; usd: number }[];
  rate: number | null;
}
export interface BudgetRow {
  key: string;
  budget: number;
  actual: number;
  computed?: boolean;
  /** The part of this row that comes from the calendar of activities. */
  activities?: number;
}
/**
 * Budget against actual for one year, in dollars. `fixed` is the year's total of
 * scheduled fixed costs. Activities are paid from the special programmes line, which grows only
 * when they cost more than it; what they bring in adds to the other contributions. Income categories with no budget line are listed after the budgeted ones.
 */
export function budgetRows(report: BudgetReport, fixed: number, activities = { expense: 0, income: 0 }): { income: BudgetRow[]; expense: BudgetRow[] } {
  const line = (direction: string, key: string) => Number(report.lines.find((row) => row.direction === direction && row.key === key)?.amount ?? 0);
  const actualIn = new Map(report.income.map((row) => [row.key, Number(row.usd)]));
  const actualOut = new Map(report.expense.map((row) => [row.key, Number(row.usd)]));
  const income: BudgetRow[] = BUDGET_INCOME.map((key) => ({ key, budget: line("in", key), actual: actualIn.get(key) ?? 0 }));
  const other = income.find((row) => row.key === "Autre contribution");
  if (other && activities.income > 0) Object.assign(other, { budget: other.budget + activities.income, activities: activities.income });
  for (const [key, actual] of actualIn) if (!(BUDGET_INCOME as readonly string[]).includes(key)) income.push({ key, budget: 0, actual });
  const tithes = Math.round((line("in", "Dîme") + line("in", "Offrande")) * TITHE_OF_TITHES * 100) / 100;
  const expense: BudgetRow[] = [
    { key: "fixes", budget: Math.round(fixed * 100) / 100, actual: actualOut.get("fixes") ?? 0, computed: true },
    { key: "dimes", budget: tithes, actual: actualOut.get("dimes") ?? 0, computed: true },
    ...BUDGET_EXPENSE.map((key) => ({ key, budget: line("out", key), actual: actualOut.get(key) ?? 0 })),
  ];
  const programmes = expense.find((row) => row.key === "prog");
  if (programmes && activities.expense > 0) Object.assign(programmes, { budget: Math.max(programmes.budget, activities.expense), activities: activities.expense });
  if ((actualOut.get("none") ?? 0) > 0) expense.push({ key: "none", budget: 0, actual: actualOut.get("none") ?? 0 });
  return { income, expense };
}

export interface FinanceReport {
  allowed: boolean;
  months: { month: string; income: number; expense: number }[];
  top_expenses: ReportEntry[];
  unjustified_count: number;
  unjustified: ReportEntry[];
  by_account: { name: string; income: number; expense: number }[];
  by_branch: { name: string; income: number; expense: number; cash: number }[];
}
export interface ReportEntry {
  entry_date: string;
  category: string;
  rubric: string | null;
  note: string | null;
  currency: string;
  amount: number;
  usd: number;
}
export interface ProjectReport {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  target: number;
  currency: "USD" | "CDF";
  lead_name: string | null;
  starts_on: string | null;
  ends_on: string | null;
  status: string;
  progress: number;
  account_id: string | null;
  steps: ProjectStep[];
  closed_on: string | null;
  closed_by_name: string | null;
  closing_note: string | null;
  collected: number;
  pending: number;
  pending_amount: number;
  /** Dollars received by month (YYYY-MM). */
  months: Record<string, number>;
  pledges: Pledge[];
}
export interface ProjectStep {
  at: string;
  by: string;
  percent: number;
  comment: string;
  corrections?: { at: string; by: string; percent: number; comment: string; reason: string }[];
}
export interface Pledge {
  id: string;
  name: string;
  phone: string | null;
  /** Zero while the pledger has not settled the amount. */
  amount: number;
  pledged_on: string | null;
  anonymous: boolean;
  history: { at: string; by: string; from: number; to: number; reason: string | null }[];
  paid: number;
  payments: { id: string; on: string; amount: number; status: string; entered_by: string | null }[];
}
/** What a pledger still has to give; money waiting for validation counts as given. */
export const pledgeLeft = (pledge: Pick<Pledge, "amount" | "payments">) => Math.max(0, Math.round((Number(pledge.amount) - pledge.payments.reduce((sum, payment) => sum + Number(payment.amount), 0)) * 100) / 100);
export const PROJECT_KINDS = ["Achat de parcelle", "Construction", "Matériel et équipement", "Implantation d'église", "Évangélisation", "Social", "Autre"] as const;
/** Twelve months back from the current one, newest first, as YYYY-MM. */
export function lastMonths(today: string, count = 12): string[] {
  const [year, month] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - index, 1));
    return date.toISOString().slice(0, 7);
  });
}

/** How money reached the church. Mobile money always carries its operator and the transaction reference. */
export const PAYMENT_METHODS = ["cash", "mobile_money", "bank", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const isPaymentMethod = (value: unknown): value is PaymentMethod => typeof value === "string" && (PAYMENT_METHODS as readonly string[]).includes(value);
export const PROVIDERS = ["mpesa", "airtel_money", "orange_money", "afrimoney", "bank", "other"] as const;
export type Provider = (typeof PROVIDERS)[number];
export const isProvider = (value: unknown): value is Provider => typeof value === "string" && (PROVIDERS as readonly string[]).includes(value);

/** The mobile money operators a church can receive gifts on. Their names are the same in every language. */
export const OPERATORS = ["mpesa", "airtel_money", "orange_money", "afrimoney"] as const;
export type Operator = (typeof OPERATORS)[number];
export const OPERATOR_NAMES: Record<Operator, string> = { mpesa: "M-Pesa", airtel_money: "Airtel Money", orange_money: "Orange Money", afrimoney: "Afrimoney" };
export const isOperator = (value: unknown): value is Operator => typeof value === "string" && (OPERATORS as readonly string[]).includes(value);
/** "+243810000001" as people read it: "+243 810 000 001". */
export const spacedPhone = (phone: string) => (/^\+243\d{9}$/.test(phone) ? phone.replace(/^(\+243)(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4") : phone);
/** A transaction reference as the operator's message shows it, without spaces. */
export const cleanReference = (value: string) => value.replace(/\s/g, "").toUpperCase();
export const isReference = (value: string) => /^[A-Z0-9./_-]{4,40}$/.test(value);

export interface GiftDesk {
  numbers: { provider: Operator; phone: string; holder: string }[];
  declared: { id: string; entry_date: string; category: string; currency: "USD" | "CDF"; amount: number; provider: Operator; reference: string; status: "pending" | "rejected"; reason: string | null }[];
}

/** Checks the payment fields of an entry form. Returns the values to store, or the field errors. */
export function readPayment(form: Record<string, string | undefined>): { ok: true; value: { payment_method: PaymentMethod | null; payment_provider: Provider | null; payment_reference: string | null } } | { ok: false; errors: Record<string, string> } {
  const method = form.payment_method || null;
  if (method !== null && !isPaymentMethod(method)) return { ok: false, errors: { payment_method: "required" } };
  const reference = (form.payment_reference ?? "").trim().slice(0, 80) || null;
  let provider: Provider | null = isProvider(form.payment_provider) ? form.payment_provider : null;
  if (method === "bank" && provider === null) provider = "bank";
  if (method === "cash") return { ok: true, value: { payment_method: "cash", payment_provider: null, payment_reference: null } };
  const errors: Record<string, string> = {};
  if (method === "mobile_money" && (provider === null || provider === "bank")) errors.payment_provider = "required";
  if (method === "mobile_money" && reference === null) errors.payment_reference = "required";
  if (reference !== null && reference.length < 3) errors.payment_reference = "tooShort";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { payment_method: method, payment_provider: method === null ? null : provider, payment_reference: method === null ? null : reference } };
}

export interface GivingStatement {
  person: { id: string; first_name: string; last_name: string; other_names: string | null; member_number: string | null };
  year: number;
  gifts: { id: string; entry_date: string; category: string; currency: "USD" | "CDF"; amount: number; status: string; receipt_number: string | null; payment_method: string | null; payment_provider: string | null; payment_reference: string | null }[];
  totals: { currency: "USD" | "CDF"; amount: number }[];
}
export interface Receipt {
  receipt_number: string;
  entry_date: string;
  category: string;
  currency: "USD" | "CDF";
  amount: number;
  payment_method: string | null;
  payment_provider: string | null;
  payment_reference: string | null;
  validated_by_name: string | null;
  validated_at: string | null;
  account: string;
  person: { first_name: string; last_name: string; other_names: string | null; member_number: string | null };
}
export const fullName = (person: { first_name: string; last_name: string; other_names: string | null }) => [person.first_name, person.other_names, person.last_name].filter(Boolean).join(" ");

/** Signed sum of entries (income positive), rounded to the cent. */
export const signedSum = (rows: { direction: string; amount: number }[]) => Math.round(rows.reduce((sum, row) => sum + (row.direction === "in" ? 1 : -1) * Number(row.amount), 0) * 100) / 100;

export const ACCOUNT_KINDS = ["cash", "bank", "mobile_money"] as const;

/** Days before its date when a supplier payment is offered to logistics for validation. */
export const SUPPLIER_NOTICE_DAYS = 14;
export interface SupplierPayment {
  id: string;
  purchase: string;
  supplier: string;
  label: string;
  due_on: string;
  amount: number;
  currency: string;
  rubric: string;
  set_aside_reason: string | null;
  request_id: string | null;
  request_reference: string | null;
  request_status: string | null;
  request_amount: number | null;
}
export type SupplierState = "upcoming" | "toValidate" | "sent" | "paid" | "refused" | "setAside";

/** Where one supplier payment stands. */
export function supplierState(payment: Pick<SupplierPayment, "due_on" | "request_status" | "set_aside_reason">, today: string): SupplierState {
  if (payment.set_aside_reason) return "setAside";
  if (payment.request_status === "paid") return "paid";
  if (payment.request_status === "rejected") return "refused";
  if (payment.request_status) return "sent";
  return payment.due_on <= addDays(today, SUPPLIER_NOTICE_DAYS) ? "toValidate" : "upcoming";
}

/** The schedule of each purchase, with what was paid and what is still owed. Payments set aside are not owed. */
export function supplierPurchases(payments: SupplierPayment[]) {
  const purchases = new Map<string, { purchase: string; supplier: string; currency: string; total: number; paid: number; left: number; payments: SupplierPayment[] }>();
  for (const payment of payments) {
    const key = `${payment.purchase}|${payment.currency}`;
    const row = purchases.get(key) ?? { purchase: payment.purchase, supplier: payment.supplier, currency: payment.currency, total: 0, paid: 0, left: 0, payments: [] };
    const paid = payment.request_status === "paid";
    const amount = paid ? (payment.request_amount ?? payment.amount) : payment.amount;
    if (!payment.set_aside_reason) {
      row.total += amount;
      if (paid) row.paid += amount;
    }
    row.left = Math.round((row.total - row.paid) * 100) / 100;
    row.payments.push(payment);
    purchases.set(key, row);
  }
  return [...purchases.values()];
}
