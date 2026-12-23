import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import type { Department, MyService, WeekDepartment } from "./model";

/** The departments the reader reports for, the church's services, and their last reports. Null when they serve nowhere. */
export async function loadMyService(access: MembersAccess): Promise<MyService | null> {
  if (!access.supabase || !access.organizationId || !access.userId) return null;
  const { data, error } = await access.supabase.rpc("my_service", { p_organization_id: access.organizationId });
  if (error) console.error("[service]", error.code, error.message);
  const value = data as unknown as MyService | null;
  return value && value.departments ? value : null;
}

export async function loadServiceWeek(access: MembersAccess, from: string): Promise<WeekDepartment[] | null> {
  if (!access.supabase || !access.organizationId) return null;
  const { data, error } = await access.supabase.rpc("service_week", { p_organization_id: access.organizationId, p_from: from });
  if (error) console.error("[service]", error.code, error.message);
  return (data as unknown as WeekDepartment[] | null) ?? null;
}

export async function loadServiceForm(access: MembersAccess, ministryId: string): Promise<(Department["form"] & { name: string }) | null> {
  if (!access.supabase) return null;
  const { data, error } = await access.supabase.rpc("service_form_get", { p_ministry: ministryId });
  if (error) console.error("[service]", error.code, error.message);
  return (data as unknown as (Department["form"] & { name: string }) | null) ?? null;
}
