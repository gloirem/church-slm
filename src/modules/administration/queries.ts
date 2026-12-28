import { isInternalEmail, showPhone } from "@/modules/auth/phone";
import type { MembersAccess } from "@/modules/members/access";
import { loadAccess } from "@/modules/governance/queries";
import { myPermissions } from "@/services/supabase/lookups";

type Json = Record<string, unknown>;
const arr = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);

export interface AccountRole {
  id: string;
  can_revoke: boolean;
  role_name: unknown;
  role_code: string;
  scope_type: string;
  branch_name: string | null;
}
export interface Account {
  profile_id: string;
  name: string | null;
  email: string | null;
  last_seen_at: string | null;
  status: string;
  person_id: string | null;
  branch_name: string | null;
  is_me: boolean;
  roles: AccountRole[];
  /** Number the account signs in with. */
  phone: string | null;
  /** The reader may give a new password link and change the number. */
  can_help: boolean;
}

/** Administration → Comptes: every login, the roles each holds, and what the reader may hand out. */
export async function loadAccounts(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const [accounts, register, departments, logins] = await Promise.all([
    access.supabase.rpc("admin_accounts", { p_organization_id: access.organizationId }),
    loadAccess(access),
    access.supabase.from("ministries").select("id, name").eq("organization_id", access.organizationId).eq("status", "active").order("name"),
    access.supabase.rpc("admin_logins", { p_organization_id: access.organizationId }),
  ]);
  if (accounts.error || !register) {
    if (accounts.error) console.error("[administration]", accounts.error.code, accounts.error.message);
    return null;
  }
  if (logins.error) console.error("[administration]", logins.error.code, logins.error.message);
  const login = new Map((logins.data ?? []).map((row) => [row.profile_id, row]));
  const rows = (arr(accounts.data) as unknown as Account[]).map((account) => {
    const own = login.get(account.profile_id);
    const internal = own?.internal_email ?? isInternalEmail(account.email);
    const name = isInternalEmail(account.name) ? (own?.phone ? showPhone(own.phone) : null) : account.name;
    return { ...account, name, email: internal ? null : account.email, phone: own?.phone ?? null, can_help: own?.can_help ?? false };
  });
  return { accounts: rows, departments: (departments.data ?? []) as { id: string; name: string }[], ...register };
}

export interface RoleRow {
  id: string;
  code: string;
  name: unknown;
  is_system: boolean;
  max_scope: string;
  organization_id: string | null;
  permissions: string[];
  holders: number;
}

/** Administration → Rôles: the system roles and the church's own, with what each allows. */
export async function loadRoles(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const supabase = access.supabase;
  const org = access.organizationId;
  const [roles, grants, holders, mine] = await Promise.all([
    supabase.from("roles").select("id, code, name, is_system, max_scope, organization_id").is("archived_at", null).neq("max_scope", "platform").order("code"),
    supabase.from("role_permissions").select("role_id, permission_code, organization_id"),
    supabase.rpc("gov_access_register", { p_organization_id: org }),
    myPermissions(org),
  ]);
  if (roles.error || grants.error) {
    console.error("[administration]", roles.error?.message ?? grants.error?.message);
    return null;
  }
  const count = new Map<string, number>();
  for (const row of arr((holders.data as Json | null)?.assignments)) {
    const id = String(row.role_id);
    count.set(id, (count.get(id) ?? 0) + 1);
  }
  const byRole = new Map<string, string[]>();
  for (const row of grants.data ?? []) {
    // A system role's grants are shared (no church); a church's own role carries the church.
    if (row.organization_id && row.organization_id !== org) continue;
    byRole.set(row.role_id, [...(byRole.get(row.role_id) ?? []), row.permission_code]);
  }
  const list: RoleRow[] = (roles.data ?? [])
    .filter((role) => role.code !== "member" && (role.organization_id === null || role.organization_id === org))
    .map((role) => ({ ...role, permissions: [...new Set(byRole.get(role.id) ?? [])].sort(), holders: count.get(role.id) ?? 0 }));
  const held = [...new Set(((mine.data ?? []) as { permission_code: string; scope_type: string }[]).filter((g) => g.scope_type === "organization").map((g) => g.permission_code))].sort();
  return { roles: list, held };
}

export interface ChurchBranch {
  id: string;
  name: string;
  code: string;
  is_headquarters: boolean;
  status: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  pastor_name: string | null;
  location: string | null;
  founded_on: string | null;
  addr_number: string | null;
  addr_avenue: string | null;
  addr_quarter: string | null;
  addr_commune: string | null;
  addr_city: string | null;
  addr_country: string | null;
  members: number;
}

/** Administration → Églises: the local churches, as in 7.5. */
export async function loadBranches(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const [branches, members] = await Promise.all([
    access.supabase
      .from("branches")
      .select("id, name, code, is_headquarters, status, address, phone, email, pastor_name, location, founded_on, addr_number, addr_avenue, addr_quarter, addr_commune, addr_city, addr_country")
      .eq("organization_id", access.organizationId)
      .is("archived_at", null)
      .order("is_headquarters", { ascending: false })
      .order("name"),
    access.supabase.from("persons").select("primary_branch_id").eq("organization_id", access.organizationId).is("archived_at", null).eq("person_type", "member"),
  ]);
  if (branches.error) {
    console.error("[administration]", branches.error.code, branches.error.message);
    return null;
  }
  const count = new Map<string, number>();
  for (const row of members.data ?? []) if (row.primary_branch_id) count.set(row.primary_branch_id, (count.get(row.primary_branch_id) ?? 0) + 1);
  return (branches.data ?? []).map((branch) => ({ ...branch, members: count.get(branch.id) ?? 0 })) as ChurchBranch[];
}

export interface PastorRow {
  id: string;
  name: string;
  branch_id: string | null;
}

/** Administration → Paramètres: the church's identity and the pastors list of the interview form. */
export async function loadSettings(access: MembersAccess) {
  if (!access.supabase || !access.organizationId) return null;
  const [organization, pastors] = await Promise.all([
    access.supabase.from("organizations").select("id, name, default_locale, timezone, base_currency").eq("id", access.organizationId).maybeSingle(),
    access.supabase.from("church_pastors").select("id, name, branch_id").eq("organization_id", access.organizationId).is("archived_at", null).order("sort_order").order("name"),
  ]);
  if (organization.error || !organization.data) return null;
  return { organization: organization.data, pastors: (pastors.data ?? []) as PastorRow[] };
}
