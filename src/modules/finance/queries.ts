import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { PAGE_SIZE, type EntryStatus, type FinanceDashboard } from "./model";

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
    .select("id, entry_date, direction, currency, amount, category, rubric, item_label, note, status, account_id, entered_by, entered_by_name, validated_by_name, unjustified, source", { count: "exact" })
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
