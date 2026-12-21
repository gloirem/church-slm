import "server-only";
import type { MembersAccess } from "./access";
import type { Celebration } from "./celebrations";

/** The celebrations of the next `days` days that the user may see; `failed` when the database refused or broke. */
export async function loadCelebrations(access: MembersAccess, days: number): Promise<{ rows: Celebration[]; failed: boolean }> {
  if (!access.supabase || !access.organizationId) return { rows: [], failed: false };
  const { data, error } = await access.supabase.rpc("upcoming_celebrations", { p_organization_id: access.organizationId, p_days: days });
  if (error) console.error("[celebrations]", error.code, error.message);
  return { rows: (data ?? []) as Celebration[], failed: Boolean(error) };
}
