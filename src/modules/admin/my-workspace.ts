import { cache } from "react";
import { createSupabaseServerClient, getSessionUserId } from "@/services/supabase/server";
import { lookupOrganization, myPermissions } from "@/services/supabase/lookups";

export interface WorkspaceRole {
  code: string;
  name: unknown;
  scope_type: string;
  branch_name: string | null;
}
export interface WorkspaceDepartment {
  id: string;
  name: string;
  role: string;
}
export interface MyWorkspace {
  held: ReadonlySet<string>;
  person: { id: string; first_name: string; last_name: string; branch_name: string | null } | null;
  displayName: string | null;
  roles: WorkspaceRole[];
  departments: WorkspaceDepartment[];
}

/**
 * The signed-in person in this church: permissions held, roles, departments.
 * Asked once per request. Null when signed out or without a database.
 */
export const loadMyWorkspace = cache(async (churchSlug: string): Promise<MyWorkspace | null> => {
  const userId = await getSessionUserId();
  if (!userId) return null;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data: organizations } = await lookupOrganization(churchSlug);
  const organizationId = organizations?.[0]?.id;
  if (!organizationId) return null;
  const [grants, workspace] = await Promise.all([myPermissions(organizationId), supabase.rpc("my_workspace", { p_organization_id: organizationId })]);
  const data = (workspace.data ?? {}) as Record<string, unknown>;
  return {
    held: new Set((grants.data ?? []).map((grant) => grant.permission_code)),
    person: (data.person as MyWorkspace["person"]) ?? null,
    displayName: typeof data.display_name === "string" ? data.display_name : null,
    roles: Array.isArray(data.roles) ? (data.roles as WorkspaceRole[]) : [],
    departments: Array.isArray(data.ministries) ? (data.ministries as WorkspaceDepartment[]) : [],
  };
});

/** Pastoral roles, most senior first: they give the greeting its title. */
export const PASTOR_ROLES = ["senior_pastor", "associate_pastor", "branch_pastor", "regional_overseer", "pastoral_counselor"] as const;

/** The role that best describes the person, for the greeting. */
export function mainRole(roles: WorkspaceRole[]): WorkspaceRole | null {
  const order = [...PASTOR_ROLES, "organization_administrator", "headquarters_administrator", "branch_administrator", "church_secretary", "finance_officer", "treasurer", "department_leader", "team_member"];
  for (const code of order) {
    const role = roles.find((row) => row.code === code);
    if (role) return role;
  }
  return roles[0] ?? null;
}
