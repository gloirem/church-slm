import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { AssignmentStatus } from "./followup-model";
import { personKey } from "./people";

interface PersonBits { first_name: string; last_name: string; other_names: string | null; phone: string | null }

export interface NeedPerson { id: string; branch_id: string; need_id: string; person_id: string | null; external_name: string | null; status: string; resolved_on: string | null; person: PersonBits | null }
export interface Need { id: string; name: string; name_key: string; created_by: string | null; people: NeedPerson[] }
export interface Account { id: string; name: string; phone: string | null; staff: boolean }
export interface News { id: string; assignment_id: string; author_profile_id: string; author_name: string; body: string; created_at: string }
export interface Assignment {
  id: string; person_id: string | null; external_name: string | null; need_id: string | null; assignee_profile_id: string; assigned_by: string;
  instruction: string; show_need: boolean; due_on: string | null; status: AssignmentStatus; closed_at: string | null; created_at: string;
  person: PersonBits | null; assignee: string; assigneePhone: string | null; by: string; news: News[];
}

const PERSON = "person:persons(first_name, last_name, other_names, phone)";

/** The needs of the church with the people this reader follows in each. */
export async function loadNeeds(access: MembersAccess): Promise<Need[]> {
  if (!access.supabase || !access.organizationId) return [];
  const [needs, people] = await Promise.all([
    access.supabase.from("pastoral_needs").select("id, name, name_key, created_by").eq("organization_id", access.organizationId).order("name"),
    access.supabase.from("pastoral_need_people").select(`id, branch_id, need_id, person_id, external_name, status, resolved_on, ${PERSON}`).eq("organization_id", access.organizationId).order("created_at").limit(2000),
  ]);
  if (needs.error || people.error) console.error("[needs]", needs.error?.message ?? people.error?.message);
  const rows = (people.data ?? []) as unknown as NeedPerson[];
  return (needs.data ?? []).map((need) => ({ ...need, people: rows.filter((row) => row.need_id === need.id) }));
}

/** Everyone with a login in the church. */
export async function loadAccounts(access: MembersAccess): Promise<Account[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data } = await access.supabase.rpc("church_accounts", { p_organization_id: access.organizationId });
  return (data ?? []).map((row) => ({ id: row.profile_id, name: row.display_name, phone: row.phone, staff: row.is_staff }));
}

/** The follow-ups entrusted, with their news; those taken back are left out. */
export async function loadAssignments(access: MembersAccess, accounts: Account[], key?: string): Promise<Assignment[]> {
  if (!access.supabase || !access.organizationId) return [];
  const { data, error } = await access.supabase
    .from("pastoral_assignments")
    .select(`id, person_id, external_name, need_id, assignee_profile_id, assigned_by, instruction, show_need, due_on, status, closed_at, created_at, ${PERSON}`)
    .eq("organization_id", access.organizationId)
    .neq("status", "withdrawn")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) console.error("[entrusted]", error.code, error.message);
  const rows = ((data ?? []) as unknown as Omit<Assignment, "assignee" | "assigneePhone" | "by" | "news">[]).filter((row) => key === undefined || personKey(row) === key);
  if (rows.length === 0) return [];
  const { data: news } = await access.supabase.from("pastoral_assignment_news").select("id, assignment_id, author_profile_id, author_name, body, created_at").eq("organization_id", access.organizationId).order("created_at").limit(2000);
  const who = new Map(accounts.map((account) => [account.id, account]));
  return rows.map((row) => ({
    ...row,
    assignee: who.get(row.assignee_profile_id)?.name ?? "Compte fermé",
    assigneePhone: who.get(row.assignee_profile_id)?.phone ?? null,
    by: who.get(row.assigned_by)?.name ?? "",
    news: (news ?? []).filter((entry) => entry.assignment_id === row.id),
  }));
}

export interface MyEntrusted {
  id: string; status: "open" | "done" | "returned"; instruction: string; due_on: string | null; created_at: string; closed_at: string | null;
  name: string; phone: string | null; district: string | null; need: string | null; by: string;
  news: { id: string; body: string; by: string; mine: boolean; at: string }[];
}

/** What was entrusted to me. Null when it could not be read. */
export async function loadMyEntrusted(access: MembersAccess): Promise<MyEntrusted[] | null> {
  if (!access.supabase || !access.organizationId) return [];
  const { data, error } = await access.supabase.rpc("my_entrusted", { p_organization_id: access.organizationId });
  if (error) {
    console.error("[my entrusted]", error.code, error.message);
    return null;
  }
  return (data ?? []) as unknown as MyEntrusted[];
}
