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
