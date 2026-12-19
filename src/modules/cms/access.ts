import "server-only";
import { connection } from "next/server";
import { fileDataset } from "@/modules/website/repository";
import { createMemorySource } from "@/modules/website/sources/memory";
import { createSupabaseSource } from "@/modules/website/sources/supabase";
import type { StaffSource } from "@/modules/website/sources/types";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { CMS_PERMISSIONS, type CmsPermission } from "./workflow";

export interface CmsAccess {
  /** False while no database is configured: screens show sample structure, writes are refused. */
  connected: boolean;
  userId: string | null;
  permissions: CmsPermission[];
  /** Church setting `cms.skip_review`: publishers may publish drafts directly. */
  skipReview: boolean;
  source: StaffSource;
  can(permission: CmsPermission): boolean;
}

/**
 * Staff view of a church's website content, under the signed-in user's own
 * session. Permissions are read to decide what the interface offers; the
 * database checks every read and write again.
 */
export async function getCmsAccess(churchSlug: string): Promise<CmsAccess> {
  // Staff screens are never prerendered: they show the content as it is now.
  await connection();
  const supabase = await createSupabaseServerClient();
  const preview = (permissions: CmsPermission[]): CmsAccess => ({
    connected: false,
    userId: null,
    permissions,
    skipReview: false,
    source: createMemorySource(fileDataset(churchSlug), "staff", () => new Date()),
    can: (permission) => permissions.includes(permission),
  });
  // Preview mode shows every area so the structure can be reviewed.
  if (!supabase) return preview([...CMS_PERMISSIONS]);

  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc("resolve_organization", { p_slug: churchSlug }),
  ]);
  const userId = claims?.claims.sub ?? null;
  const organization = organizations?.[0];
  if (!userId || !organization) return { ...preview([]), connected: true, userId };

  const now = new Date().toISOString();
  const { data: assignments } = await supabase
    .from("role_assignments")
    .select("role_id")
    .eq("profile_id", userId)
    .eq("organization_id", organization.id)
    .is("revoked_at", null)
    .lte("valid_from", now)
    .or(`valid_to.is.null,valid_to.gt.${now}`);
  const roleIds = [...new Set((assignments ?? []).map((assignment) => assignment.role_id))];
  const [{ data: granted }, { data: setting }] = await Promise.all([
    roleIds.length > 0
      ? supabase.from("role_permissions").select("permission_code").in("role_id", roleIds)
      : Promise.resolve({ data: [] as { permission_code: string }[] }),
    supabase
      .from("settings")
      .select("value")
      .eq("organization_id", organization.id)
      .is("branch_id", null)
      .eq("key", "cms.skip_review")
      .maybeSingle(),
  ]);
  const codes = new Set((granted ?? []).map((row) => row.permission_code));
  const permissions = CMS_PERMISSIONS.filter((permission) => codes.has(permission));

  return {
    connected: true,
    userId,
    permissions,
    skipReview: setting?.value === true,
    source: createSupabaseSource(supabase, organization.id, "staff"),
    can: (permission) => permissions.includes(permission),
  };
}
