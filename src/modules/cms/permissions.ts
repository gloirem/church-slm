import { CMS_PERMISSIONS, type CmsPermission } from "./workflow";

/** One row of the database function `my_permissions(org_id)`. */
export interface PermissionGrant {
  permission_code: string;
  scope_type: string;
  region_id: string | null;
  branch_id: string | null;
}

export interface EffectivePermissions {
  /** Held at any scope (organization, region or branch). */
  any: CmsPermission[];
  /** Held for the whole church: what organization-wide screens need. */
  organization: CmsPermission[];
}

/**
 * Website permissions out of the rows `my_permissions` returned. The database
 * has already applied every rule (revocation, validity, suspension, plan
 * modules); this only sorts the answer by scope.
 */
export function effectivePermissions(grants: readonly PermissionGrant[]): EffectivePermissions {
  const held = (rows: readonly PermissionGrant[]) => {
    const codes = new Set(rows.map((row) => row.permission_code));
    return CMS_PERMISSIONS.filter((permission) => codes.has(permission));
  };
  return { any: held(grants), organization: held(grants.filter((row) => row.scope_type === "organization")) };
}
