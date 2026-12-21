import "server-only";
import { connection } from "next/server";
import { fileDataset } from "@/modules/website/repository";
import { createMemorySource } from "@/modules/website/sources/memory";
import { createSupabaseSource } from "@/modules/website/sources/supabase";
import type { StaffSource } from "@/modules/website/sources/types";
import { createSupabaseServerClient } from "@/services/supabase/server";
import { effectivePermissions } from "./permissions";
import { CMS_PERMISSIONS, type CmsPermission } from "./workflow";
import { lookupOrganization, myPermissions } from "@/services/supabase/lookups";

export interface CmsAccess {
  /** False while no database is configured: screens show sample structure, writes are refused. */
  connected: boolean;
  userId: string | null;
  permissions: CmsPermission[];
  /** Church setting `cms.skip_review`: publishers may publish drafts directly. */
  skipReview: boolean;
  source: StaffSource;
  /** Held at any scope (the whole church, a region or a branch). */
  can(permission: CmsPermission): boolean;
  /** Held for the whole church: needed by organization-wide screens (profile, homepage sections, menus). */
  canForChurch(permission: CmsPermission): boolean;
}

/**
 * Staff view of a church's website content, under the signed-in user's own
 * session. Permissions come from the database function `my_permissions` and
 * only decide what the interface offers; the database checks every read and
 * write again.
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
    canForChurch: (permission) => permissions.includes(permission),
  });
  // Preview mode shows every area so the structure can be reviewed.
  if (!supabase) return preview([...CMS_PERMISSIONS]);

  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    lookupOrganization(churchSlug),
  ]);
  const userId = claims?.claims.sub ?? null;
  const organization = organizations?.[0];
  if (!userId || !organization) return { ...preview([]), connected: true, userId };

  // The database answers "what may this user do here?" (`my_permissions`), with
  // revocation, validity, suspension and plan modules already applied.
  const [{ data: grants }, { data: setting }] = await Promise.all([
    myPermissions(organization.id),
    supabase
      .from("settings")
      .select("value")
      .eq("organization_id", organization.id)
      .is("branch_id", null)
      .eq("key", "cms.skip_review")
      .maybeSingle(),
  ]);
  const held = effectivePermissions(grants ?? []);
  const permissions = held.any;

  return {
    connected: true,
    userId,
    permissions,
    skipReview: setting?.value === true,
    source: createSupabaseSource(supabase, organization, "staff"),
    can: (permission) => permissions.includes(permission),
    canForChurch: (permission) => held.organization.includes(permission),
  };
}
