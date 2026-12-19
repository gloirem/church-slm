import "server-only";
import type { MembersAccess } from "@/modules/members/access";
import { displayName, PAGE_SIZE } from "@/modules/members/model";

export async function loadSessions(access: MembersAccess, page: number) {
  if (!access.supabase || !access.organizationId) return { rows: [], total: 0, failed: false };
  const { data, error } = await access.supabase.rpc("search_attendance_sessions", {
    p_organization_id: access.organizationId,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error) console.error("[attendance]", error.code, error.message);
  return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0), failed: Boolean(error) };
}

/** One session with the list to tick and, once closed, its corrections. */
export async function loadSession(access: MembersAccess, sessionId: string, search: string) {
  if (!access.supabase || !access.organizationId) return null;
  const { data: session } = await access.supabase
    .from("attendance_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("organization_id", access.organizationId)
    .maybeSingle();
  if (!session) return null;
  const [{ data: roster }, { count }, { data: corrections }] = await Promise.all([
    access.supabase.rpc("attendance_roster", { p_session_id: sessionId, p_search: search || undefined }),
    access.supabase.from("attendance_records").select("id", { count: "exact", head: true }).eq("session_id", sessionId),
    access.supabase
      .from("attendance_corrections")
      .select("id, person_id, action, reason, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const personIds = [...new Set((corrections ?? []).map((row) => row.person_id))];
  const { data: persons } = personIds.length
    ? await access.supabase.from("persons").select("id, first_name, last_name, other_names").in("id", personIds)
    : { data: [] };
  const names = new Map(
    (persons ?? []).map((person) => [person.id, displayName({ firstName: person.first_name, lastName: person.last_name, otherNames: person.other_names })]),
  );
  return {
    session,
    present: count ?? 0,
    roster: (roster ?? []).map((row) => ({
      personId: row.person_id,
      name: displayName({ firstName: row.first_name, lastName: row.last_name, otherNames: row.other_names }),
      type: row.person_type,
      present: row.present,
      self: row.method === "self",
    })),
    corrections: (corrections ?? []).map((row) => ({ ...row, name: names.get(row.person_id) ?? null })),
  };
}
