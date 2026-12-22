import "server-only";
import { connection } from "next/server";
import { showPhone } from "@/modules/auth/phone";
import type { MembersAccess } from "@/modules/members/access";
import { createSupabaseServerClient } from "@/services/supabase/server";
import type { FamilyLink, HouseholdPerson } from "./model";
import { lookupOrganization, myPermissions } from "@/services/supabase/lookups";

/**
 * Everything the signed-in person may see about themself. Every read goes
 * through their own session: the own-record policies of the database decide,
 * and the two `my_*` functions return names only.
 */
export async function loadPortal(churchSlug: string) {
  await connection();
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { state: "preview" } as const;

  const [{ data: claims }, { data: organizations }] = await Promise.all([
    supabase.auth.getClaims(),
    lookupOrganization(churchSlug),
  ]);
  const userId = claims?.claims.sub;
  const organizationId = organizations?.[0]?.id;
  if (!userId || !organizationId) return { state: "signedOut" } as const;

  const [{ data: grants }, { data: person, error }] = await Promise.all([
    myPermissions(organizationId),
    supabase
      .from("persons")
      .select("id, first_name, last_name, other_names, date_of_birth, gender, email, phone, address, preferred_locale, primary_branch_id")
      .eq("organization_id", organizationId)
      .eq("profile_id", userId)
      .is("archived_at", null)
      .maybeSingle(),
  ]);
  const staff = (grants?.length ?? 0) > 0;
  if (error) console.error("[portal]", error.code, error.message);
  if (error) return { state: "failed" } as const;
  if (!person) return { state: "noRecord", staff } as const;

  const [{ data: member }, { data: branch }, { data: housemates }, { data: relationships }, { data: baptism }, { data: application }, { data: attendance }, { data: assignments }, { data: tasks }] = await Promise.all([
    supabase
      .from("members")
      .select("member_number, status, joined_on, branch_id")
      .eq("person_id", person.id)
      .is("archived_at", null)
      .maybeSingle(),
    supabase.from("branches").select("name").eq("id", person.primary_branch_id).maybeSingle(),
    supabase.rpc("my_household", { p_organization_id: organizationId }),
    supabase.rpc("my_relationships", { p_organization_id: organizationId }),
    supabase.from("baptisms").select("baptized_on, place").eq("person_id", person.id).is("archived_at", null).maybeSingle(),
    supabase.from("membership_applications").select("id, applied_on").eq("person_id", person.id).eq("status", "pending").maybeSingle(),
    supabase.rpc("my_attendance", { p_organization_id: organizationId }),
    supabase.rpc("my_assignments", { p_organization_id: organizationId }),
    supabase.from("operational_tasks").select("id, title, due_on").eq("assigned_person_id", person.id).eq("status", "open").order("due_on").limit(20),
  ]);

  const household = housemates?.[0]
    ? {
        name: housemates[0].household_name,
        address: housemates[0].address,
        people: housemates.map(
          (row): HouseholdPerson => ({
            personId: row.person_id,
            firstName: row.first_name,
            lastName: row.last_name,
            role: row.household_role,
            isMe: row.is_me,
          }),
        ),
      }
    : null;
  const links = (relationships ?? []).map(
    (row): FamilyLink => ({
      id: `${row.relationship_id}-${row.recorded_on_me ? "mine" : "theirs"}`,
      kind: row.kind,
      recordedOnMe: row.recorded_on_me,
      name: row.first_name && row.last_name ? `${row.last_name.toLocaleUpperCase("fr")} ${row.first_name}` : row.outside_name,
      phone: row.outside_phone,
      emergency: row.is_emergency_contact,
      guardian: row.is_authorized_guardian,
    }),
  );

  return { state: "ready", staff, person, member, branchName: branch?.name ?? null, household, links, baptism, application, attendance: attendance ?? [], assignments: assignments ?? [], tasks: tasks ?? [] } as const;
}

/**
 * For the staff record of a person: do they have a login, is an invitation
 * open, and may the reader invite them. Granting access belongs to whoever
 * holds `access.manage` for the whole church; the database checks it again.
 */
export async function loadPortalAccess(access: MembersAccess, personId: string) {
  const none = { hasLogin: false, canInvite: false, pending: null };
  if (!access.supabase || !access.organizationId) return none;
  const [{ data: person }, { data: grants }] = await Promise.all([
    access.supabase.from("persons").select("profile_id").eq("id", personId).maybeSingle(),
    myPermissions(access.organizationId),
  ]);
  const canInvite = (grants ?? []).some(
    (grant) => grant.permission_code === "access.manage" && grant.scope_type === "organization",
  );
  const hasLogin = Boolean(person?.profile_id);
  if (!canInvite || hasLogin) return { hasLogin, canInvite, pending: null };

  const { data: pending } = await access.supabase
    .from("invitations")
    .select("id, email, phone, expires_at")
    .eq("person_id", personId)
    .eq("status", "pending")
    .maybeSingle();
  return {
    hasLogin,
    canInvite,
    pending: pending ? { id: pending.id, email: pending.phone ? showPhone(pending.phone) : pending.email, expiresAt: pending.expires_at } : null,
  };
}
