import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { MEMBER_PERMISSIONS, type BranchOption, type MemberPermission } from "./model";
import { lookupOrganization, myPermissions } from "@/services/supabase/lookups";

type Client = NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>;

export interface MembersAccess {
  /** False while no database is configured: screens show their structure, writes are refused. */
  connected: boolean;
  userId: string | null;
  organizationId: string | null;
  supabase: Client | null;
  /** Branches the user may read (row-level security has already filtered them). */
  branches: BranchOption[];
  /** Held at any scope. The database checks every read and write again, per branch. */
  can(permission: MemberPermission): boolean;
  /** Branches where the user holds the permission; `null` = every branch of the church. */
  branchesFor(permission: MemberPermission): BranchOption[];
}

/**
 * The signed-in user's view of the membership module. Permissions come from
 * the database function `my_permissions` (revocation, validity, suspension and
 * plan modules already applied) and only decide what the interface offers.
 */
export const getMembersAccess = cache(async (churchSlug: string): Promise<MembersAccess> => {
  await connection();
  const supabase = await createSupabaseServerClient();
  const none = (connected: boolean, userId: string | null): MembersAccess => ({
    connected,
    userId,
    organizationId: null,
    supabase: null,
    branches: [],
    // Preview mode offers every action so the screens can be reviewed.
    can: () => !connected,
    branchesFor: () => [],
  });
  if (!supabase) return none(false, null);

  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    lookupOrganization(churchSlug),
  ]);
  const userId = claims?.claims.sub ?? null;
  const organization = organizations?.[0];
  if (!userId || !organization) return none(true, userId);

  const [{ data: grants }, { data: branchRows }] = await Promise.all([
    myPermissions(organization.id),
    supabase
      .from("branches")
      .select("id, name, region_id, status, archived_at")
      .eq("organization_id", organization.id)
      .order("name"),
  ]);
  const rows = (grants ?? []).filter((grant) => (MEMBER_PERMISSIONS as readonly string[]).includes(grant.permission_code));
  const active = (branchRows ?? []).filter((branch) => branch.status === "active" && branch.archived_at === null);

  const branchesFor = (permission: MemberPermission): BranchOption[] => {
    const mine = rows.filter((grant) => grant.permission_code === permission);
    if (mine.some((grant) => grant.scope_type === "organization")) return active;
    return active.filter((branch) =>
      mine.some(
        (grant) =>
          (grant.scope_type === "branch" && grant.branch_id === branch.id) ||
          (grant.scope_type === "region" && grant.region_id !== null && grant.region_id === branch.region_id),
      ),
    );
  };

  return {
    connected: true,
    userId,
    organizationId: organization.id,
    supabase,
    branches: active.map(({ id, name }) => ({ id, name })),
    can: (permission) => rows.some((grant) => grant.permission_code === permission),
    branchesFor: (permission) => branchesFor(permission).map(({ id, name }) => ({ id, name })),
  };
});
